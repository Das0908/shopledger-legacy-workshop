const assert = require('node:assert/strict');
const test = require('node:test');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

test('invoice shows the billed total and GST for a discounted mixed HSN order', () => {
  const items = [
    { id: 1, sku: 'RICE', name: 'Rice', hsn: '1006', price: 500, qty: 2 },
    { id: 2, sku: 'GHEE', name: 'Ghee', hsn: '0405', price: 1000, qty: 1 }
  ];

  const billed = pricing.computeTotals(items, 'SAVE10');
  assert.deepEqual(billed.lines.map(({ gstPercent, discount, tax }) => ({
    gstPercent, discount, tax
  })), [
    { gstPercent: 5, discount: 75, tax: 46.25 },
    { gstPercent: 12, discount: 75, tax: 111 }
  ]);
  assert.deepEqual(
    { subtotal: billed.subtotal, discount: billed.discount, tax: billed.tax,
      cgst: billed.cgst, sgst: billed.sgst, total: billed.total },
    { subtotal: 2000, discount: 150, tax: 157.25, cgst: 78.63, sgst: 78.62, total: 2007.25 }
  );

  const order = {
    id: 42, items, coupon: 'SAVE10', subtotal: billed.subtotal,
    discount: billed.discount, tax: billed.tax, total: billed.total
  };
  const { rows, ...figures } = invoice.computeInvoiceFigures(order);
  assert.deepEqual(figures, {
    subtotal: 2000, discount: 150, tax: 157.25, cgst: 78.63, sgst: 78.62, total: 2007.25
  });
  assert.deepEqual(rows.map(({ gstPercent, lineTax }) => ({ gstPercent, lineTax })), [
    { gstPercent: 5, lineTax: 46.25 },
    { gstPercent: 12, lineTax: 111 }
  ]);

  const html = invoice.render(order);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">\u20b9157\.25/);
  assert.match(html, /Invoice Total<\/td><td class="r">\u20b92007\.25/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('invoice applies checkout GST rules to zero, decimal, and percentage rate overrides', () => {
  const items = [0, 0.05, 5].map((gstRate) => ({ price: 1000, qty: 1, gstRate }));

  const billed = pricing.computeTotals(items);
  const printed = invoice.computeInvoiceFigures({ items });
  assert.deepEqual(billed.lines.map((line) => line.tax), [0, 50, 50]);
  assert.deepEqual(printed.rows.map((row) => row.lineTax), [0, 50, 50]);
  assert.equal(billed.tax, 100);
  assert.equal(printed.tax, 100);
});

test('invoice GST sums the same rounded line taxes as checkout', () => {
  const items = ['A', 'B', 'C'].map((name) => ({ name, price: 0.03, qty: 1 }));

  const billed = pricing.computeTotals(items);
  const printed = invoice.computeInvoiceFigures({ items });
  assert.deepEqual(printed.rows.map((row) => row.lineTax), [0.01, 0.01, 0.01]);
  assert.equal(billed.tax, 0.03);
  assert.equal(billed.total, 0.12);
  assert.equal(printed.tax, 0.03);
  assert.equal(printed.total, 0.12);
});

test('invoice still warns when a saved total differs from current pricing', () => {
  const order = { id: 44, items: [{ price: 100, qty: 1 }], total: 119 };

  const html = invoice.render(order);
  assert.match(html, /Accountant Reconciliation Notice/);
  assert.match(html, /by -\u20b91\.00\./);
});

test('invoice omits the reconciliation notice when the totals match', () => {
  const order = { id: 43, items: [{ price: 100, qty: 1 }], total: 118 };

  const html = invoice.render(order);
  assert.match(html, /Invoice Total<\/td><td class="r">\u20b9118\.00/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

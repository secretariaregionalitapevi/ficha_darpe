'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const dates = require('../public/date-input');

test('datas brasileiras convertem para API sem trocar dia e mês', () => {
    assert.equal(dates.toISO('02/04/2005'), '2005-04-02');
    assert.equal(dates.toISO('02042005'), '2005-04-02');
    assert.equal(dates.display('2026-12-04'), '04/12/2026');
    for (const value of ['31/04/2005', '29/02/2025', '02/04/005', '2/4/2005', 'aa/bb/cccc']) assert.equal(dates.toISO(value), '');
    assert.equal(dates.toISO('29/02/2024'), '2024-02-29');
});

test('digitação, seleção, exclusão e correção não reescrevem o campo nem movem o cursor', () => {
    const events = {}, input = {value: '', selectionStart: 0, selectionEnd: 0, setCustomValidity(message) { this.error = message; }, addEventListener(name, fn) { events[name] = fn; }};
    dates.attach(input, () => '2026-12-04');
    assert.equal(input.type, 'text');
    for (const [value, cursor] of [['02/04/2005', 1], ['0/04/2005', 1], ['03/04/2005', 2], ['02042005', 8], ['', 0]]) {
        Object.assign(input, {value, selectionStart: cursor, selectionEnd: cursor});
        events.input();
        assert.equal(input.value, value);
        assert.equal(input.selectionStart, cursor);
        assert.equal(input.selectionEnd, cursor);
    }
    input.value = '02042005'; events.blur();
    assert.equal(input.value, '02/04/2005');
    assert.equal(input.error, '');
    input.value = '02/04/0005'; events.input(); assert.match(input.error, /1900/);
    input.value = '05/12/2026'; events.input(); assert.match(input.error, /futura/);
    input.value = '31/02/2005'; events.blur(); assert.match(input.error, /data válida/);
    input.value = ''; dates.validate(input, '2026-12-04'); assert.equal(input.error, '');
});

'use strict';
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.DarpeDates = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    function display(value) {
        const text = String(value || '');
        if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.split('-').reverse().join('/');
        if (/^\d{8}$/.test(text)) return text.slice(0, 2) + '/' + text.slice(2, 4) + '/' + text.slice(4);
        return text;
    }
    function toISO(value) {
        const match = display(value).match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (!match) return '';
        const iso = `${match[3]}-${match[2]}-${match[1]}`;
        const date = new Date(iso + 'T12:00:00Z');
        return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === iso ? iso : '';
    }
    function validate(input, today) {
        const iso = toISO(input.value);
        const message = !input.value ? '' : !iso ? 'Informe uma data válida no formato dd/mm/AAAA.'
            : iso < '1900-01-01' ? 'Informe uma data a partir de 01/01/1900.'
            : iso > today ? 'A data não pode ser futura.' : '';
        input.setCustomValidity(message);
    }
    function attach(input, today) {
        input.type = 'text';
        input.inputMode = 'numeric';
        input.maxLength = 10;
        input.placeholder = 'dd/mm/AAAA';
        input.pattern = '[0-9]{2}/[0-9]{2}/[0-9]{4}';
        input.title = 'Digite dd/mm/AAAA ou os 8 números da data.';
        input.spellcheck = false;
        // Do not rewrite the value or selection while typing: corrections stay at the caret.
        input.addEventListener('input', () => validate(input, today()));
        const finish = () => {
            input.value = display(input.value);
            validate(input, today());
        };
        input.addEventListener('change', finish);
        input.addEventListener('blur', finish);
    }
    return {display, toISO, validate, attach};
});

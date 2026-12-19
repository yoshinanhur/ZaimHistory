const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { buildData } = require('../generate');

const headers = ['日付', 'カテゴリ', 'カテゴリの内訳', '品目', 'メモ', 'お店', '支出'];
const repeatedExpense = ['2026-01-02', '食費', '食品', 'パン', '', '店A', '500'];
const anotherExpense = ['2026-01-03', '食費', '食品', '牛乳', '', '店B', '200'];

function writeCsv(directory, name, rows) {
    const content = [headers, ...rows]
        .map(row => row.map(value => `"${value.replace(/"/g, '""')}"`).join(','))
        .join('\n');
    fs.writeFileSync(path.join(directory, name), content, 'utf8');
}

test('merges all CSVs, removes cross-file duplicate occurrences, and retains repeats within each file', t => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zaim-history-'));
    t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));

    writeCsv(dataDir, 'Zaim.20260101.csv', [
        repeatedExpense,
        repeatedExpense
    ]);
    writeCsv(dataDir, 'Zaim.20260201.csv', [
        repeatedExpense,
        repeatedExpense,
        anotherExpense
    ]);

    const data = buildData(dataDir);

    assert.equal(data.source, '2 CSVファイルを統合');
    assert.equal(data.duplicateCount, 2);
    assert.equal(data.transactions.length, 3);
    assert.equal(data.transactions.filter(transaction => transaction.item === 'パン').length, 2);
    assert.equal(data.transactions.filter(transaction => transaction.item === '牛乳').length, 1);
});

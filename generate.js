const fs = require('fs');
const path = require('path');

const projectDir = __dirname;
const dataDir = path.join(projectDir, 'Data');
const templatePath = path.join(projectDir, 'index.html.template');
const outputPath = path.join(projectDir, 'index.html');
const requiredColumns = ['日付', 'カテゴリ', 'カテゴリの内訳', '品目', 'メモ', 'お店', '支出'];

function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;

    for (let index = 0; index < text.length; index += 1) {
        const character = text[index];
        if (quoted) {
            if (character === '"' && text[index + 1] === '"') {
                field += '"';
                index += 1;
            } else if (character === '"') {
                quoted = false;
            } else {
                field += character;
            }
        } else if (character === '"') {
            quoted = true;
        } else if (character === ',') {
            row.push(field);
            field = '';
        } else if (character === '\n') {
            row.push(field.replace(/\r$/, ''));
            rows.push(row);
            row = [];
            field = '';
        } else {
            field += character;
        }
    }

    if (quoted) throw new Error('CSVの引用符が閉じられていません。');
    if (field || row.length) {
        row.push(field.replace(/\r$/, ''));
        rows.push(row);
    }
    return rows;
}

function parseDate(value, source, rowNumber) {
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) throw new Error(`${source} ${rowNumber}行目: 日付が不正です (${value})`);

    const date = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
        throw new Error(`${source} ${rowNumber}行目: 日付が不正です (${value})`);
    }
    return value;
}

function loadTransactions(filePath) {
    const source = path.basename(filePath);
    const text = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const rows = parseCsv(text);
    if (rows.length < 2) throw new Error(`${source}: データ行がありません。`);

    const headers = rows[0];
    const indices = Object.fromEntries(requiredColumns.map(column => {
        const index = headers.indexOf(column);
        if (index < 0) throw new Error(`${source}: 必須列「${column}」がありません。`);
        return [column, index];
    }));

    const transactions = [];
    rows.slice(1).forEach((values, index) => {
        if (values.every(value => !value.trim())) return;
        const rowNumber = index + 2;
        if (values.length !== headers.length) {
            throw new Error(`${source} ${rowNumber}行目: 列数が一致しません (期待値 ${headers.length}, 実際 ${values.length})`);
        }

        const rawAmount = values[indices['支出']].replace(/,/g, '').trim();
        const amount = Number(rawAmount);
        if (!rawAmount || !Number.isFinite(amount)) {
            throw new Error(`${source} ${rowNumber}行目: 支出金額が不正です (${rawAmount})`);
        }
        if (amount === 0) return;

        transactions.push({
            date: parseDate(values[indices['日付']].trim(), source, rowNumber),
            category: values[indices['カテゴリ']].trim() || '未分類',
            subcategory: values[indices['カテゴリの内訳']].trim() || '内訳なし',
            item: values[indices['品目']].trim() || '品目なし',
            memo: values[indices['メモ']].trim(),
            shop: values[indices['お店']].trim() || '店名なし',
            amount
        });
    });
    return transactions;
}

function transactionKey(transaction) {
    return JSON.stringify([
        transaction.date,
        transaction.category,
        transaction.subcategory,
        transaction.item,
        transaction.memo,
        transaction.shop,
        transaction.amount
    ]);
}

function buildData(sourceDir = dataDir) {
    const csvFiles = fs.readdirSync(sourceDir)
        .filter(fileName => path.extname(fileName).toLowerCase() === '.csv')
        .sort();
    if (csvFiles.length === 0) throw new Error('DataフォルダにCSVファイルがありません。');

    const transactions = [];
    const maxOccurrences = new Map();
    let totalCount = 0;

    csvFiles.forEach(fileName => {
        const fileOccurrences = new Map();
        const fileTransactions = loadTransactions(path.join(sourceDir, fileName));
        fileTransactions.forEach(transaction => {
            totalCount += 1;
            const key = transactionKey(transaction);
            const occurrence = (fileOccurrences.get(key) || 0) + 1;
            fileOccurrences.set(key, occurrence);

            if (occurrence > (maxOccurrences.get(key) || 0)) {
                transactions.push(transaction);
                maxOccurrences.set(key, occurrence);
            }
        });
    });

    if (transactions.length === 0) throw new Error('CSVファイル全体から支出データが見つかりません。');
    transactions.sort((a, b) => a.date.localeCompare(b.date) || a.shop.localeCompare(b.shop, 'ja'));
    return {
        source: csvFiles.length === 1 ? csvFiles[0] : `${csvFiles.length} CSVファイルを統合`,
        duplicateCount: totalCount - transactions.length,
        transactions
    };
}

function generate() {
    const data = buildData();
    const template = fs.readFileSync(templatePath, 'utf8');
    const marker = '/*__ZAIM_DATA__*/';
    if (!template.includes(marker)) throw new Error('HTMLテンプレートにデータ埋め込み位置がありません。');

    const safeJson = JSON.stringify(data).replace(/</g, '\\u003c');
    fs.writeFileSync(outputPath, template.replace(marker, safeJson), 'utf8');
    console.log(`Generated index.html: ${data.transactions.length} transactions from ${data.source} (${data.duplicateCount} duplicates removed)`);
}

if (require.main === module) {
    try {
        generate();
    } catch (error) {
        console.error(`生成に失敗しました: ${error.message}`);
        process.exitCode = 1;
    }
}

module.exports = { buildData };

#!/usr/bin/env node
// After SignPath signed the Windows installer, its bytes changed: rebuild its .blockmap with
// electron-builder's app-builder (as electron-builder does) and rewrite latest.yml (sha512 + size,
// top level and in files[]) so electron-updater accepts the signed file and differential updates work.
// Usage: node smartsetter/signpath-update-latest.js release
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const {execFileSync} = require('child_process');

const {appBuilderPath} = require('app-builder-bin');

const dir = process.argv[2] || 'release';
const yml = path.join(dir, 'latest.yml');
let text = fs.readFileSync(yml, 'utf8');
const exes = fs.readdirSync(dir).filter((f) => (/^SmartSetter-Chat-Setup-.*\.exe$/).test(f));
if (exes.length !== 1) {
    throw new Error(`expected one installer in ${dir}, found ${exes.length}`);
}
const exe = exes[0];
const buf = fs.readFileSync(path.join(dir, exe));
const sha512 = crypto.createHash('sha512').update(buf).digest('base64');
const size = buf.length;

const blockmap = path.join(dir, `${exe}.blockmap`);
fs.rmSync(blockmap, {force: true});
const info = JSON.parse(execFileSync(appBuilderPath, ['blockmap', '--input', path.join(dir, exe), '--output', blockmap]).toString());
if (info.sha512 !== sha512 || info.size !== size) {
    throw new Error(`blockmap tool saw a different file: ${JSON.stringify(info)}`);
}

text = text.replace(/^(\s*sha512: ).*$/gm, `$1${sha512}`);
text = text.replace(/^(\s*size: ).*$/gm, `$1${size}`);
if (!text.includes(exe)) {
    throw new Error(`latest.yml does not mention ${exe}`);
}
fs.writeFileSync(yml, text);
console.log(`latest.yml updated for signed ${exe}: size ${size}`);
console.log(text);

// Stamps the icon and version strings into the packaged Windows exe.
// resedit is pure JavaScript, so no wine is needed on Linux.
const fs = require('node:fs');
const path = require('node:path');
const ResEdit = require('resedit');

const exe = process.argv[2];
if (!exe) {
  console.error('usage: node set-win-icon.js <path to .exe>');
  process.exit(1);
}
const ico = ResEdit.Data.IconFile.from(fs.readFileSync(path.join(__dirname, 'icon.ico')));
const data = fs.readFileSync(exe);
const file = ResEdit.NtExecutable.from(data);
const res = ResEdit.NtExecutableResource.from(file);

ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
  res.entries, 1, 1033, ico.icons.map((i) => i.data));

const [vi] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
vi.setStringValues({ lang: 1033, codepage: 1200 }, {
  CompanyName: 'moonspiid',
  FileDescription: 'Silent Vector',
  LegalCopyright: '\u00a9 2026 moonspiid',
  OriginalFilename: path.basename(exe),
  ProductName: 'Silent Vector',
  FileVersion: '2.0.0',
  ProductVersion: '2.0.0',
});
vi.setFileVersion(2, 0, 0, 0);
vi.setProductVersion(2, 0, 0, 0);
vi.outputToResourceEntries(res.entries);

res.outputResource(file);
fs.writeFileSync(exe, Buffer.from(file.generate()));
console.log(`stamped ${exe}`);

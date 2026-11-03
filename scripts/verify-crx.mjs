import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
import {unzipSync} from 'fflate';

function fields(bytes) {
  let offset = 0;
  function integer() {
    let value = 0, shift = 0, next;
    do { if (offset >= bytes.length || shift > 49) throw new Error('Invalid protobuf'); next = bytes[offset++]; value += (next & 127)*2**shift; shift += 7; } while(next & 128);
    return value;
  }
  const entries = new Map();
  while(offset < bytes.length) {
    const tag = integer();
    if ((tag & 7) !== 2) throw new Error('Unexpected CRX header field');
    const length = integer(), end = offset+length;
    if(end > bytes.length) throw new Error('Truncated protobuf');
    const key = Math.floor(tag/8), list = entries.get(key) ?? [];
    list.push(bytes.subarray(offset,end)); entries.set(key,list); offset = end;
  }
  return entries;
}
for (const name of (await fs.readdir('dist')).filter(name=>name.endsWith('.crx'))) {
  const bytes = await fs.readFile(path.join('dist',name));
  if(bytes.toString('ascii',0,4) !== 'Cr24' || bytes.readUInt32LE(4) !== 3) throw new Error('Not CRX3');
  const end = 12+bytes.readUInt32LE(8), header = fields(bytes.subarray(12,end));
  const signedHeader = header.get(10000)?.[0];
  if(!signedHeader) throw new Error('Missing signed data');
  const length = Buffer.alloc(4); length.writeUInt32LE(signedHeader.length);
  const signed = Buffer.concat([Buffer.from('CRX3 SignedData\0'),length,signedHeader,bytes.subarray(end)]);
  const id = fields(signedHeader).get(1)?.[0];
  let valid = false;
  for (const [field,algorithm] of [[2,'RSA'],[3,'ECDSA']]) {
    for (const proof of header.get(field) ?? []) {
      const details = fields(proof), publicBytes = details.get(1)?.[0], signature = details.get(2)?.[0];
      if (!publicBytes || !signature || !id) continue;
      const publicKey = crypto.createPublicKey({key:publicBytes,format:'der',type:'spki'});
      const matchesId = crypto.createHash('sha256').update(publicBytes).digest().subarray(0,16).equals(id);
      const verified = crypto.verify('sha256',signed,publicKey,signature);
      const altered = Buffer.from(signed); altered[altered.length-1] ^= 1;
      if (crypto.verify('sha256',altered,publicKey,signature)) throw new Error('Tamper check failed');
      if (matchesId && verified) {valid = true; console.log(`${name}: ${algorithm} SHA256 signature verified; altered content rejected`);}
    }
  }
  if(!valid) throw new Error('Developer proof invalid');
  const entries = unzipSync(bytes.subarray(end));
  const manifest = JSON.parse(Buffer.from(entries['manifest.json']).toString());
  if (!entries['THIRD_PARTY_NOTICES.txt']) throw new Error('Missing third party notices');
  if(Object.keys(entries).some(name=>/\.(map|pem)$/.test(name)||/^(src|tests|private-keys)\//.test(name))) throw new Error('Unexpected private/source entries');
  console.log(`  ${manifest.name} ${manifest.version}; ${Object.keys(entries).length} files; no PEM/source maps/source tree`);
}

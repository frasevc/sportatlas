import {readFile,appendFile} from 'node:fs/promises';
const meta=JSON.parse(await readFile(new URL('../multisport-meta.json',import.meta.url),'utf8'));
const last=Date.parse(meta.cusFetchedAt||meta.fetchedAt||'');
const age=Date.now()-last;
const refresh=!Number.isFinite(last)||age>=24*60*60*1000;
console.log(refresh
 ?'ČUS snapshot is at least 24 hours old; refreshing official fallback directory.'
 :'ČUS snapshot is fresh; reusing the existing directory and skipping redundant requests.');
if(process.env.GITHUB_OUTPUT)await appendFile(process.env.GITHUB_OUTPUT,'refresh='+String(refresh)+'\n');

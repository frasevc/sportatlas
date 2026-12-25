import assert from 'node:assert/strict';
import { multisportEventsFor } from '../multisport.mjs';

const data=await multisportEventsFor('biathlon');
assert.equal(data.sport,'biathlon');
assert.ok(data.events.length>0,'Expected official Czech Biathlon Evidence events.');
assert.match(data.source,/Evidence ČSB.*REST API/,'Biathlon must use the official Evidence API as its primary source.');
assert.ok(data.events.every(event=>Array.isArray(event.races)&&event.races.length>0),'Each event must include its official race list.');
assert.ok(data.events.some(event=>event.resultsFiles?.length>0),'Expected official results PDFs in the Evidence feed.');
const badUrls=data.events.filter(event=>typeof event.url!=='string'||!event.url.startsWith('https://evidence.biatlon.cz/'));
console.log('Biathlon event URL sample:',data.events.slice(0,3).map(event=>({url:event.url,type:typeof event.url,results:event.resultsFiles?.length})));
assert.equal(badUrls.length,0,'Biathlon event links must point to official Evidence resources.');

console.log(JSON.stringify({
  source:data.source,
  totalRaces:data.totalRaces,
  events:data.events.length,
  eventsWithResults:data.events.filter(event=>event.resultsFiles?.length).length,
  resultPdfs:data.events.reduce((sum,event)=>sum+(event.resultsFiles?.length||0),0),
  sample:data.events.slice(0,3).map(event=>({name:event.name,date:event.date,place:event.place,races:event.raceCount,results:event.resultsFiles.length}))
},null,2));

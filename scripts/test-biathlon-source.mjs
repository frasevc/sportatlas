import assert from 'node:assert/strict';
import { multisportEventsFor } from '../multisport.mjs';
const data=await multisportEventsFor('biathlon');
assert.equal(data.sport,'biathlon');
assert.ok(data.events.length>0,'Expected official Czech Biathlon calendar events.');
assert.equal(data.resultsUrl,'https://evidence.biatlon.cz/','Biathlon results must link to the official Evidence portal.');
assert.ok(data.events.every(event=>event.resultsUrl===data.resultsUrl),'Every biathlon event must expose the official results portal.');
console.log(JSON.stringify({source:data.source,events:data.events.length,calendar:data.calendarUrl,results:data.resultsUrl},null,2));

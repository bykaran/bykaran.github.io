import assert from 'node:assert/strict';
import { parseEuraxessList, parseRss, parseDate, classifyType, classifyFields } from './crawl-positions.mjs';

assert.equal(parseDate('28 Aug 2024 - 16:00 (Europe/Warsaw)'), '2024-08-28');
assert.equal(parseDate('August 28th, 2026'), '2026-08-28');
assert.equal(parseDate('2026-09-01T10:00:00Z'), '2026-09-01');
assert.equal(parseDate('05/07/2026'), '2026-07-05');
assert.equal(parseDate('no date'), '');
assert.equal(classifyType('PhD Student in Materials Science'), 'PhD');
assert.equal(classifyType('Postdoctoral Researcher (m/f/d)'), 'Postdoc');
assert.equal(classifyType('Summer internship in robotics'), 'Internship');
assert.equal(classifyType('Marie Curie Fellowship'), 'Fellowship');
assert.ok(classifyFields('Corrosion fatigue of AlSi10Mg alloy').includes('Materials & metallurgy'));

const html = `<div class="results">
<article class="ecl-content-item"><div class="ecl-content-item__body">
 <h3><a href="/jobs/531663">PhD position in computational materials science</a></h3>
 <div>Organisation/Company</div><div>Technical University of Denmark</div>
 <div>Country</div><div>Denmark</div>
 <div>Application Deadline</div><div>15 Feb 2099 - 23:59 (Europe/Copenhagen)</div>
 <div>Posted on</div><div>12 Dec 2026</div>
 <a href="/jobs/531663">Read more</a></div></article>
<article><h3><a href="https://euraxess.ec.europa.eu/jobs/531700?foo=1">Postdoctoral researcher in battery modelling</a></h3>
 <p>Organisation: KU Leuven</p><p>Country: Belgium</p><p>Application Deadline: 1 Mar 2099</p></article></div>`;
const got = parseEuraxessList(html);
assert.equal(got.length, 2);
assert.equal(got[0].title, 'PhD position in computational materials science');
assert.equal(got[0].org, 'Technical University of Denmark');
assert.equal(got[0].country, 'Denmark');
assert.equal(got[0].deadline, '2099-02-15');
assert.equal(got[0].posted, '2026-12-12');
assert.equal(got[0].type, 'PhD');
assert.equal(got[1].url, 'https://euraxess.ec.europa.eu/jobs/531700');
assert.equal(got[1].org, 'KU Leuven');
assert.equal(got[1].type, 'Postdoc');

const rss = `<rss><channel><item><title><![CDATA[PhD Studentship in Alloy Corrosion]]></title><link>https://www.jobs.ac.uk/job/ABC123/phd-studentship</link>
<description><![CDATA[<p>University of Sheffield</p><p>Location: Sheffield</p><p>Salary: £19,237</p><p>Closes: 30 Jun 2099</p>]]></description><pubDate>Mon, 14 Dec 2026 09:00:00 GMT</pubDate></item></channel></rss>`;
const r = parseRss(rss);
assert.equal(r.length, 1);
assert.equal(r[0].id, 'jobsacuk-ABC123'); assert.equal(r[0].type, 'PhD'); assert.equal(r[0].deadline, '2099-06-30');
assert.equal(r[0].country, 'United Kingdom'); assert.equal(r[0].posted, '2026-12-14'); assert.ok(r[0].funded);
console.log('crawler tests passed');

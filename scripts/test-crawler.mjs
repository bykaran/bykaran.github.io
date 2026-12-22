import assert from 'node:assert/strict';
import { parseEuraxessList, parseAcademicPositions, enrichFromEuraxessDetail, judgeFunding, sanitizeAi, isEurope, normCountry, parseDate, classifyType, classifyFields } from './crawl-positions.mjs';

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

assert.equal(got[0].funding, 'salaried');
assert.ok(isEurope('The Netherlands') && isEurope('Czechia') && !isEurope('Canada') && !isEurope('United States'));
assert.equal(normCountry('the Netherlands'), 'Netherlands');
assert.equal(judgeFunding('Scholarship', 'This scholarship is fully funded: tuition waiver, monthly stipend and accommodation', false).funding, 'fully-funded');
assert.deepEqual(judgeFunding('Scholarship', 'Fully funded. Covers accommodation and travel allowance', false).perks.sort(), ['Accommodation', 'Salary / stipend', 'Travel']);
assert.equal(judgeFunding('PhD', 'This is a self-funded PhD', true).funding, 'unfunded');
assert.equal(judgeFunding('Internship', 'Great experience', false).funding, 'unknown');

const detail = `<main><h1>PhD Fellowship</h1><div>Organisation/Company</div><div>University of Oslo</div><div>Country</div><div>Norway</div><div>City</div><div>Oslo</div><div>Research Field</div><div>Engineering » Materials engineering</div><div>Application Deadline</div><div>14 Jan 2099 - 23:59 (Europe/Oslo)</div><h2>Offer Description</h2><p>We offer a salary of NOK 550 000 per year, health insurance and relocation support.</p></main>`;
const en = enrichFromEuraxessDetail({ ...got[0], org: '' }, detail);
assert.equal(en.org, 'University of Oslo'); assert.equal(en.city, 'Oslo'); assert.equal(en.deadline, '2099-01-14');
assert.ok(en.perks.includes('Relocation') && en.perks.includes('Health insurance')); assert.ok(en.detail);

const ap = `<div><a href="/ad/aarhus-university/2027/dias-fellow-in-law-ai-and-robotics/458899"><h3>PhD Fellow in Corrosion Modelling, Department of Engineering</h3></a>
<p>Three-year funded PhD position in computational modelling of corrosion in metals and alloys with salary according to agreement.</p>
<ul><li>Published 1 week ago</li><li>Closes 25 Feb 2099</li><li>PhD</li></ul><div>Aarhus University</div><div>Aarhus, Denmark</div></div>
<a href="/ad/ku-leuven/2027/postdoc-battery/458900">Postdoc in battery materials</a><div>Closes 1 Mar 2099</div><div>KU Leuven</div><div>Leuven, Belgium</div>`;
const apr = parseAcademicPositions(ap);
assert.equal(apr.length, 2);
assert.equal(apr[0].org, 'Aarhus University'); assert.equal(apr[0].city, 'Aarhus'); assert.equal(apr[0].country, 'Denmark');
assert.equal(apr[0].deadline, '2099-02-25'); assert.equal(apr[0].type, 'PhD'); assert.equal(apr[0].url, 'https://academicpositions.com/ad/aarhus-university/2027/dias-fellow-in-law-ai-and-robotics/458899');
assert.equal(apr[1].country, 'Belgium'); assert.equal(apr[1].type, 'Postdoc');

const clean = sanitizeAi({ type: 'PhD', fields: ['Physics', 'Nonsense'], funding: 'fully-funded', perks: ['Accommodation', 'Yacht'], summary: 'ok', deadline: '2099-05-01', org: 'X' }, { title: 'T 2099', evidence: '', deadline: '', org: '' });
assert.deepEqual(clean.fields, ['Physics']); assert.deepEqual(clean.perks, ['Accommodation']); assert.equal(clean.deadline, '2099-05-01'); assert.equal(clean.org, 'X');
assert.equal(sanitizeAi({ deadline: '2031-01-01' }, { title: 'T', evidence: 'nothing', deadline: '' }).deadline, undefined);
console.log('crawler tests passed');

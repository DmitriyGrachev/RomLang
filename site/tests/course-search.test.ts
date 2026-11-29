import test from 'node:test';
import assert from 'node:assert/strict';
import {academyUnits} from '../lib/course/academy.ts';
import {courseSearchLevel,suggestedCourseSituations} from '../lib/course/course-search.ts';

test('housing queries lead to the real rental situation, respecting explicit level filters',()=>{
 for(const query of ['Квартира','снять квартиру','АРЕНДА КВАРТИРЫ','apartament','închiriere']){
  const result=suggestedCourseSituations(query,'all',academyUnits);
  assert.equal(result.length,1,query);
  assert.equal(result[0]?.id,'ACA.A2.04',query);
  assert.equal(result[0]?.page,'academy',query);
  assert.equal(result[0]?.title,academyUnits.find(unit=>unit.id==='ACA.A2.04')?.title);
 }
 assert.equal(suggestedCourseSituations('квартира','A1',academyUnits)[0]?.id,'ACA.A1.05');
 assert.deepEqual(suggestedCourseSituations('квартира','B2',academyUnits),[]);
 assert.deepEqual(suggestedCourseSituations('квартира','all',[]),[]);
 assert.deepEqual(suggestedCourseSituations('квартирныймаркер','all',academyUnits),[]);
});

test('search crosses a default browsing level but preserves a deliberately chosen level',()=>{
 assert.equal(courseSearchLevel('te-am','A0',false),'all');
 assert.equal(courseSearchLevel('квартира','A0',false),'all');
 assert.equal(courseSearchLevel('','A0',false),'A0');
 assert.equal(courseSearchLevel('  ','A2',false),'A2');
 assert.equal(courseSearchLevel('te-am','A1',true),'A1');
 assert.equal(courseSearchLevel('te-am','all',true),'all');
});

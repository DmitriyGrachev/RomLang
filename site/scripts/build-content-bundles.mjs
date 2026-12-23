import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import d0 from '../content/dialogues/A0.json' with {type: 'json'};
import d1 from '../content/dialogues/A1.json' with {type: 'json'};
import d2 from '../content/dialogues/A2.json' with {type: 'json'};
import d3 from '../content/dialogues/B1.json' with {type: 'json'};
import d4 from '../content/dialogues/B2.json' with {type: 'json'};
import dt from '../content/dialogues/topics.json' with {type: 'json'};
import extraPractice from '../content/extra-practice.json' with {type: 'json'};
import topics from '../content/topics.json' with {type: 'json'};
import wordSets from '../content/word-sets.json' with {type: 'json'};
import editions from '../content/deep/editions.json' with {type: 'json'};
import A1 from '../content/presentation/A1.json' with {type: 'json'};
import A2 from '../content/presentation/A2.json' with {type: 'json'};
import B1 from '../content/presentation/B1.json' with {type: 'json'};
import B2 from '../content/presentation/B2.json' with {type: 'json'};
import phraseMissions from '../content/phrase-missions.json' with {type: 'json'};
import courseLanguageIndex from '../content/course-language-index.json' with {type: 'json'};
import {
  academyCounts, academyMap, academySources, academyUnits, academyWritingTasks,
} from '../lib/course/academy.ts';
import {phraseMap, phraseRecall, chapterPhraseIds} from '../lib/course/phrase-catalog.ts';
import {coverageLink} from '../lib/course/coverage-material.ts';
import {curriculumCounts} from '../lib/course/curriculum.ts';
import {
  asLesson, catalog, checkpoints, courseVersion, dictionary, examB2, exerciseOwner,
  lessons, levels, lifeUnits, missions, modules, practiceTopics, theoryExtensions,
} from '../lib/course/data.ts';
import {isOptionalChapter, pathOrder, pathPrerequisites} from '../lib/course/learner-path.ts';
import {DEEP_VERSION} from '../lib/course/deep-engine.ts';
import {deepChapters, deepSources, studyLevels} from '../lib/course/deep.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {endingGroups} from '../lib/course/ending-practice.ts';
import {examPaperMap} from '../lib/course/exams.ts';
import {romanianGlossary} from '../lib/course/romanian-glossary.ts';
import {teachingForLesson, teachingForMission} from '../lib/course/support.ts';
import {buildTextbookIndex, normalizeTextbookSearch} from '../lib/course/textbook.ts';
import {wordPictures, wordSetCards} from './word-set-cards.mjs';
import {visualsForChapter} from '../lib/course/theory-visuals.ts';
import {requiredUnitWritingId} from '../lib/course/writing.ts';

const json = value => JSON.stringify(value) + '\n';
const identify = ({id, title, level}) => ({id, title, level});
const immutablePath = (path, contents) => {
  const digest = createHash('sha256').update(contents).digest('hex');
  return `${digest}/${path}`;
};

export function hashContent(files) {
  const hash = createHash('sha256');
  for (const path of [...files.keys()].sort()) {
    // JSON has no literal NUL bytes, so paths and payloads are unambiguous.
    hash.update(path).update('\0').update(files.get(path)).update('\0');
  }
  return hash.digest('hex');
}

function exerciseMembership({id, objectiveId, familyId, mode, practiceRevision, sinceSchedulePolicy}) {
  return {id, objectiveId, familyId, mode, practiceRevision, sinceSchedulePolicy};
}

export function gradingExerciseKey(item) {
  const {answers, kind, caseSensitive, punctuationSensitive, acceptMissingMarks} = item;
  return {
    ...exerciseMembership(item), answers, kind, caseSensitive, punctuationSensitive,
    ...(acceptMissingMarks === undefined ? {} : {acceptMissingMarks}),
  };
}

export function gradingCatalog() {
  const rubricKeys = rubric => rubric.map(({key}) => ({key}));
  const listeningKeys = questions => questions.map(({answers, frames}) => ({answers, frames}));
  const studyChapters = deepChapters.map(chapter => {
    const {id, exercises, objectives, listening, writing, speaking} = chapter;
    return [id, {
      id,
      editionIndex: chapter.editionIndex,
      exercises: exercises.map(gradingExerciseKey),
      objectives: objectives.map(({id, skill}) => ({id, skill})),
      listening: {
        questions: listeningKeys(listening.questions),
        transferQuestions: listeningKeys(listening.transferQuestions),
      },
      writing: {
        rubric: rubricKeys(writing.rubric),
        transferRubric: writing.transferRubric && rubricKeys(writing.transferRubric),
      },
      speaking: {rubric: rubricKeys(speaking.rubric)},
    }];
  });
  const transferPrompts = deepChapters.flatMap(chapter => chapter.objectives.flatMap(({id}) => {
    const prompt = coverageLink(id).transferPrompt;
    return prompt ? [[id, prompt]] : [];
  }));
  return {
    studyChapters,
    transferPrompts,
    examPapers: [...catalog.examPapers],
    examProfile: catalog.examProfile,
    examProfiles: [...catalog.examProfiles],
    // Legacy grading checks only whether choices is non-empty.
    exercises: [...catalog.exercises].map(([id, {answers, choices, strictSpelling, tag, skill}]) => [
      id, {answers, choices: choices?.length ? [true] : undefined, strictSpelling, tag, skill},
    ]),
    lessonIds: [...catalog.lessonIds],
    wordIds: [...catalog.wordIds],
    wordRecall: [...catalog.wordRecall].map(([id, {answers}]) => [id, {answers}]),
    endingCards: endingCards.map(({id, answers}) => ({id, answers})),
    missions: missions.map(({id, variants}) => [id, {
      variants: variants.map(({nodes}) => ({
        nodes: nodes.map(({id, options}) => ({
          id, options: options.map(({good, next}) => ({good, next})),
        })),
      })),
    }]),
    productionCriteria: [...catalog.productionCriteria],
    lessonExercises: [...catalog.lessonExercises],
    writingTasks: [...catalog.writingTasks],
    checkpointIds: [...catalog.checkpointIds],
  };
}

export function pathProjection() {
  const sections = new Map(modules.map(({id, level, title, checkpoint_id}, index) => [id, {
    id, level, title, order: index + 1, checkpointId: checkpoint_id, chapterIds: [], situationIds: [],
  }]));
  const moduleByLesson = new Map(modules.flatMap(module => module.lessons.map(({id}) => [id, module])));
  const chapters = pathOrder(deepChapters).map(({id, level, strand, legacyLessonIds, academyIds}, index) => {
    const order = index + 1;
    let sectionId;
    if (level === 'A0') {
      sectionId = `A0:${encodeURIComponent(strand)}`;
      if (!sections.has(sectionId)) {
        const title = isOptionalChapter(id) ? 'Звуки и письмо — подробно' : strand;
        sections.set(sectionId, {id: sectionId, level, title, order, chapterIds: [], situationIds: []});
      }
    } else {
      const links = new Map();
      for (const lessonId of new Set(legacyLessonIds)) {
        const owner = moduleByLesson.get(lessonId);
        if (owner?.level === level) links.set(owner.id, (links.get(owner.id) ?? 0) + 1);
      }
      [sectionId] = [...links.keys()].sort((a, b) => links.get(b) - links.get(a)
        || sections.get(a).order - sections.get(b).order);
      assert(sectionId, `${id} needs a same-level legacy lesson for its section`);
    }
    sections.get(sectionId).chapterIds.push(id);
    return {id, level, order, strand, legacyLessonIds, academyIds, sectionId};
  });
  const life = lifeUnits.map(({id, level, anchorLessonId}) => {
    const owner = moduleByLesson.get(anchorLessonId);
    assert(owner?.level === level, `${id} needs a same-level anchor lesson`);
    sections.get(owner.id).situationIds.push(id);
    return {id, level, anchorLessonId, sectionId: owner.id};
  });
  const academy = academyUnits.map(unit => ({id: unit.id, writingId: requiredUnitWritingId(unit)}));
  return {
    chapters, academy, life,
    sections: [...sections.values()]
      .filter(section => section.checkpointId || section.situationIds.length || section.chapterIds.length)
      .sort((a, b) => Number(a.level !== 'A0') - Number(b.level !== 'A0') || a.order - b.order),
  };
}

function todayProjection(path) {
  const byId = new Map(deepChapters.map(chapter => [chapter.id, chapter]));
  return {
    ...path,
    chapterVersion: DEEP_VERSION,
    phraseMissions,
    chapters: path.chapters.map(entry => {
      const chapter = byId.get(entry.id);
      const phraseIds = chapterPhraseIds(chapter.id);
      return {
        ...entry,
        summary: chapter.summary,
        examples: chapter.examples.slice(0, 1).map(({ro, ru}) => ({ro, ru})),
        objectives: chapter.objectives.map(({id, label}) => ({id, label})),
        exercises: chapter.exercises.map(exerciseMembership),
        phraseIds: phraseIds.length ? phraseIds : undefined,
        lifeId: lifeUnits.find(unit => chapter.legacyLessonIds.includes(unit.anchorLessonId))?.id,
        academyId: chapter.academyIds.find(id => academyMap.has(id)),
      };
    }),
    // Today filters an unscoped due deck with no query and only displays counts.
    wordIds: [...catalog.wordIds],
  };
}

function routeProjection(path) {
  const counts = level => curriculumCounts(modules, lessons, checkpoints, missions, level);
  return {
    ...path,
    counts: {all: counts(), ...Object.fromEntries(levels.map(({level}) => [level, counts(level)]))},
    academyCounts,
    modules: modules.map(module => {
      const mission = missions.find(item => item.moduleId === module.id);
      return {
        id: module.id,
        lessonIds: module.lessons.map(({id}) => id),
        checkpointId: module.checkpoint_id,
        mission: mission && identify(mission),
      };
    }),
  };
}

/** @type {Record<string, Record<string, unknown>>} */
const presentations = {A1, A2, B1, B2};

export function chapterPresentation({level, exercises}, byLevel = presentations) {
  const variants = byLevel[level];
  if (!variants) return {};
  const entries = exercises
    .filter(({id, mode}) => mode === 'practice' && Object.hasOwn(variants, id))
    .map(({id}) => [id, variants[id]]);
  return entries.length ? {presentation: Object.fromEntries(entries)} : {};
}

export function buildContentBundles(out) {
  const items = new Map();
  const exerciseBundles = new Map();
  const add = (group, id, value, exercises = []) => {
    assert.match(id, /^[\p{L}\d._-]+$/u);
    assert(id !== '.' && id !== '..', `Invalid content ID: ${id}`);
    const path = `${group}/${id}.json`;
    assert(!items.has(path), `Duplicate bundle path: ${path}`);
    items.set(path, json(value));
    for (const exercise of exercises) {
      assert(!exerciseBundles.has(exercise.id), `Duplicate exercise bundle: ${exercise.id}`);
      exerciseBundles.set(exercise.id, [group, id]);
    }
  };

  for (const chapter of deepChapters) {
    const keys = Object.keys(chapter.editionIndex ?? {});
    const subset = group => Object.fromEntries(keys.filter(key => group[key]).map(key => [key, group[key]]));
    add('deep', chapter.id, {
      chapter,
      ...chapterPresentation(chapter),
      mission: phraseMissions[chapter.id],
      editions: keys.length ? {exercises: subset(editions.exercises), productive: subset(editions.productive)} : undefined,
      sources: Object.fromEntries(chapter.sourceIds.map(id => [id, deepSources[id]])),
      visuals: visualsForChapter(chapter.id),
      coverage: Object.fromEntries(chapter.objectives.map(({id}) => [id, coverageLink(id)])),
    });
  }

  const lessonMetadata = modules.flatMap((module, i) => {
    const {id: moduleId, level} = module;
    return [...module.lessons, {id: module.checkpoint_id}].map((meta, order) => {
      const lesson = asLesson(meta.id);
      const base = {id: lesson.id, title: lesson.shortTitle, goal: lesson.goal, moduleId, level, order: order + 1};
      if (meta.id === module.checkpoint_id) {
        const checkpoint = checkpoints.find(item => item.id === meta.id);
        add('lesson', meta.id, {
          lesson, checkpoint: true, moduleId: checkpoint.moduleId,
          missions: missions.filter(mission => mission.moduleId === moduleId).map(mission => ({
            mission, teaching: teachingForMission(mission),
          })),
        }, lesson.exercises);
      } else {
        const words = dictionary.filter(word => word.moduleId === moduleId);
        const practice = practiceTopics.find(topic => topic.id === meta.id);
        add('lesson', meta.id, {
          lesson,
          moduleId,
          teaching: teachingForLesson(lesson, words),
          theory: theoryExtensions.get(meta.id),
          practice,
        }, [...lesson.exercises, ...(practice?.exercises ?? [])]);
      }
      return {...base, prerequisites: meta.prerequisites, moduleOrder: i + 1};
    });
  });

  for (const unit of academyUnits) {
    add('academy', unit.id, {
      unit,
      workshops: academyWritingTasks.filter(task => task.unitId === unit.id && task.id !== unit.writing.id),
      sources: Object.fromEntries(unit.sourceIds.map(id => [id, academySources[id]])),
    }, [...unit.exercises, ...unit.checkpoint, ...unit.readings.flatMap(reading => reading.questions)]);
  }
  for (const unit of lifeUnits) add('life', unit.id, unit, unit.exercises);
  const papers = [...catalog.examPapers.values()];
  const examMetadata = [];
  for (const id of new Set(papers.map(paper => paper.id))) {
    const editions = papers.filter(paper => paper.id === id);
    add('exam', id, {
      editions,
      profiles: Object.fromEntries(editions.map(({profileVersion}) => [
        profileVersion, catalog.examProfiles.get(profileVersion),
      ])),
    });
    examMetadata.push(identify(examPaperMap.get(id) ?? editions.at(-1)));
  }
  add('exam', 'legacy-b2', {legacy: examB2}, [
    ...examB2.grammar, ...examB2.reading.flatMap(reading => reading.questions),
  ]);
  examMetadata.push({id: 'legacy-b2', title: examB2.title});
  for (const {level} of levels) {
    const words = dictionary.filter(word => word.moduleId.split('.')[0] === level);
    add('dict', level, {words, recall: words.map(({id}) => catalog.wordRecall.get(id))});
  }
  add('dialogues', 'all', [...d0, ...d1, ...d2, ...d3, ...d4, ...dt]);
  add('extra-practice', 'all', extraPractice);
  for (const {id, cards} of topics) add('topics', id, cards);
  const wordById = new Map(dictionary.map(word => [word.id, word]));
  for (const set of wordSets) add('sets', set.id, wordSetCards(set, wordById));
  add('sets', 'pictures', wordPictures(wordSets, wordById));
  add('phrases', 'A0', {words: [...phraseMap.values()], recall: [...phraseRecall.values()]});
  for (const group of endingGroups) add('endings', group, endingCards.filter(card => card.group === group));

  add('search', 'language', courseLanguageIndex);
  add('search', 'glossary', romanianGlossary);
  add('search', 'textbook', {
    sources: deepSources,
    chapters: buildTextbookIndex(deepChapters).map(({chapter, fields}) => ({
      ...identify(chapter), strand: chapter.strand, summary: chapter.summary, fields,
    })),
  });
  add('search', 'situations', {
    life: lifeUnits.map(unit => {
      const related = deepChapters.filter(chapter => chapter.legacyLessonIds.includes(unit.anchorLessonId));
      return {
        ...identify(unit), domain: unit.domain, goal: unit.goal,
        chapterIds: related.map(({id}) => id),
        normalized: normalizeTextbookSearch([
          unit.title, unit.domain, unit.goal,
          ...unit.words.flatMap(word => [word.ro, word.ru]),
          ...unit.phrases.flatMap(phrase => [phrase.ro, phrase.ru]),
          ...related.map(chapter => chapter.title),
        ].join(' ')),
      };
    }),
    academy: academyUnits.map(unit => ({...identify(unit), goals: unit.goals})),
  });

  const itemCount = items.size;
  const pathProjectionData = pathProjection();
  items.set('today.json', json(todayProjection(pathProjectionData)));
  items.set('route.json', json(routeProjection(pathProjectionData)));
  const bundlePaths = Object.fromEntries([...items].map(([path, contents]) => [
    path, immutablePath(path, contents),
  ]));
  const index = {
    courseVersion,
    bundlePaths,
    studyLevels,
    deep: pathOrder(deepChapters).map((chapter, i) => ({
      ...identify(chapter), order: i + 1, prerequisites: pathPrerequisites(chapter, pathProjectionData.chapters[0].id),
      objectiveIds: chapter.objectives.map(({id}) => id),
      skills: {
        listening: {questions: chapter.listening.questions.length},
        speaking: true,
        writing: {targetWords: chapter.writing.targetWords},
      },
    })),
    modules: modules.map((module, i) => ({
      ...identify(module), goal: module.outcome, order: i + 1, lexical_coverage: module.lexical_coverage,
    })),
    lessons: lessonMetadata,
    academy: academyUnits.map(identify),
    life: lifeUnits.map(identify),
    exams: examMetadata,
    exerciseOwner: Object.fromEntries([
      ...exerciseOwner,
      ...deepChapters.flatMap(chapter => chapter.exercises.map(({id}) => [id, chapter.id])),
    ]),
    fragmentOwners: {
      exerciseBundles: Object.fromEntries(exerciseBundles),
      words: Object.fromEntries([
        ...dictionary.map(word => [word.id, word.moduleId.split('.')[0]]),
        ...[...phraseMap.keys()].map(id => [id, 'A0']),
      ]),
      endings: Object.fromEntries(endingCards.map(card => [card.id, card.group])),
      missions: Object.fromEntries(missions.map(mission => [
        mission.id, modules.find(module => module.id === mission.moduleId).checkpoint_id,
      ])),
      writing: Object.fromEntries([
        ...academyWritingTasks.map(task => [task.id, ['academy', task.unitId]]),
        ...examB2.writing.map(task => [task.id, ['exam', 'legacy-b2']]),
      ]),
    },
    examProfile: catalog.examProfile,
    lessonExercises: Object.fromEntries(catalog.lessonExercises),
    productionCriteria: Object.fromEntries(catalog.productionCriteria),
    checkpointIds: [...catalog.checkpointIds],
    wordIds: [...catalog.wordIds],
  };
  const root = new Map([
    ['index.json', json(index)],
  ]);
  const bundles = new Map([...items].map(([path, contents]) => [bundlePaths[path], contents]));
  const contentHash = hashContent(new Map([...root, ...bundles]));

  const write = (path, contents) => {
    mkdirSync(dirname(path), {recursive: true});
    writeFileSync(path, contents);
  };
  for (const [path, contents] of bundles) write(join(out, path), contents);
  root.set('index.json', json({...index, contentHash}));
  for (const [path, contents] of root) {
    if (path !== 'index.json') write(join(out, path), contents);
  }
  write(join(out, 'index.json'), root.get('index.json'));
  return {contentHash, itemCount, bundlePaths};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const {values} = parseArgs({options: {
    out: {type: 'string'},
    'grading-only': {type: 'boolean'},
  }});
  if (values['grading-only']) {
    const out = values.out ?? '.generated/server';
    mkdirSync(out, {recursive: true});
    const path = join(out, 'grading-catalog.json');
    const temporary = path + '.' + process.pid + '.tmp';
    try {
      writeFileSync(temporary, json(gradingCatalog()));
      renameSync(temporary, path);
    } finally {
      rmSync(temporary, {force: true});
    }
  } else {
    const out = values.out ?? '.generated/content';
    const {itemCount} = buildContentBundles(out);
    console.log(`Wrote ${itemCount} content bundles to ${out}`);
  }
}

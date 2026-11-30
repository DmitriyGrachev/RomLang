import type {StudySessionState} from './study-session-core.ts';

/** Lives with one mounted course account. A guest can consult a rule without losing the draft. */
export class ActiveStudySession {
 private value:StudySessionState|null=null;
 read(){return this.value}
 remember(value:StudySessionState){this.value=value}
}

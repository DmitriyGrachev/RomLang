'use client';

import {useEffect, useState} from 'react';
import {loadWordPictures} from '../../lib/course/content-client';
import './word-sets.css';

/** The picture of a dictionary word. It is a decoration, so a word without one and a failed load show nothing. */
export function WordPicture({id}: {id: string}) {
  const [pictures, setPictures] = useState<Record<string, string>>();
  useEffect(() => {
    let active = true;
    void loadWordPictures().then(value => { if (active) setPictures(value); }, () => {});
    return () => { active = false; };
  }, []);
  const picture = pictures?.[id];
  return picture ? <div className="rl-word-picture" aria-hidden="true">{picture}</div> : null;
}

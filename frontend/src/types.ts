/* The shapes of the data. The server sends them (server.py), "button" and "place" are added when the board is drawn. */

import type { KIND, STATUS } from "./elements.js";

export type Status = keyof typeof STATUS;
export type Kind = keyof typeof KIND;

export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
export interface View extends Point { zoom: number }

export interface Company { id: number; name: string; note: string | null }

export interface Card {
  id: number;
  company_id: number;
  company: string;
  label: string | null;
  x: number | null;    // null until you move the card, then its place is calculated
  y: number | null;
  button: HTMLElement;
  place: Point;
  folded?: Size | undefined;
}

/** A file in the data folder. */
export interface StoredFile { id: number; path: string; added_on: string | null }
export interface JobDocument extends StoredFile { kind: Kind; sent: number | boolean }    // SQLite sends 0 or 1
export type SharedDocument = StoredFile;

/** What you can write down about a job. Everything but the title may be missing. */
export interface JobFacts {
  title: string;
  location: string | null;
  start_date: string | null;
  url: string | null;
  description: string | null;
  contact: string | null;
  salary: string | null;
  priority: number | null;
  fit: string | null;
  drawback: string | null;
  note: string | null;
}

export interface StatusChange { status: Status; since: string }

export interface Job extends JobFacts, StatusChange {
  id: number;
  company_id: number;
  company: string;
  card_id: number;
  redo: { status: Status } | null;
  documents: JobDocument[];
  shared_documents: number[];    // only the ids
  history: StatusChange[];
  button: HTMLButtonElement;
}

/** A job that a language model filled in. It can leave out any fact. */
export interface Suggestion extends Partial<JobFacts> { id: number; title: string; company: string; created_on: string }

export interface AreaFacts extends Point, Size { title: string; color: string }
export interface Area extends AreaFacts { id: number; button: HTMLElement }

export interface Trash {
  jobs: { id: number; title: string; company: string; days_left: number }[];
  documents: { id: number; path: string; company: string; job: string; days_left: number }[];
  areas: { id: number; title: string; days_left: number }[];
}

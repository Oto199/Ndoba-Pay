import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./config.ts";

/** Tiny JSON-file document store. One file per service; synchronous writes keep it crash-consistent enough for a demo. */
export class Store<T extends Record<string, Record<string, any>>> {
  private file: string;
  data: T;
  constructor(name: string, initial: T) {
    this.file = path.join(DATA_DIR, `${name}.json`);
    this.data = fs.existsSync(this.file) ? { ...initial, ...JSON.parse(fs.readFileSync(this.file, "utf8")) } : initial;
  }
  save() {
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
  get<K extends keyof T>(col: K, id: string): T[K][string] | undefined { return this.data[col][id]; }
  put<K extends keyof T>(col: K, id: string, v: T[K][string]) { (this.data[col] as Record<string, unknown>)[id] = v; this.save(); return v; }
  all<K extends keyof T>(col: K): T[K][string][] { return Object.values(this.data[col]); }
}

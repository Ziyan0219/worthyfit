import type { StepDefinition } from "./step.js";
import { WorthyfitError } from "@worthyfit/shared";

export class StepRegistry {
  private readonly map = new Map<string, StepDefinition<unknown, unknown>>();

  register<I, O>(def: StepDefinition<I, O>): void {
    if (this.map.has(def.kind)) {
      throw new WorthyfitError("conflict", `step ${def.kind} already registered`);
    }
    this.map.set(def.kind, def as StepDefinition<unknown, unknown>);
  }

  get(kind: string): StepDefinition<unknown, unknown> {
    const def = this.map.get(kind);
    if (!def) {
      throw new WorthyfitError("not_found", `no step registered for kind=${kind}`);
    }
    return def;
  }

  has(kind: string): boolean {
    return this.map.has(kind);
  }
}

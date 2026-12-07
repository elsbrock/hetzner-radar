/**
 * CPU names and specs.
 *
 * Hetzner names CPUs inconsistently ("AMD EPYC™ 7502P", "2x Intel® Xeon®
 * Gold 6438Y+"). Specs come from `data/cpu-specs.json`, generated from
 * Geekbench data by `scripts/update-cpu-specs.ts`, keyed by normalised name.
 */

import cpuSpecTable from "../data/cpu-specs.json";

export interface CpuSpec {
  cores: number;
  threads: number;
  score: number;
  multicore_score: number;
  family: string;
}

const SPECS = cpuSpecTable as Record<string, CpuSpec>;

export type CpuVendor = "AMD" | "Intel" | "Other";

/** "2x Intel® Xeon® Gold 6438Y+" → "Intel Xeon Gold 6438Y+" (the spec table key). */
export function normalizeCpuName(name: string): string {
  return name
    .replace(/^\d+x\s+/, "")
    .replace(/[®™]/g, "")
    .replace(/Prozessor\s/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Sockets, from a "2x " prefix. */
export function socketCount(name: string): number {
  const match = name.match(/^(\d+)x\s+/);
  return match ? parseInt(match[1], 10) : 1;
}

export interface CpuEnrichment {
  cpu_cores: number | null;
  cpu_threads: number | null;
  cpu_generation: string | null;
  cpu_score: number | null;
  cpu_multicore_score: number | null;
}

/** Spec fields for a raw Hetzner CPU name, scaled by socket count; nulls when unknown. */
export function enrichCpu(rawName: string): CpuEnrichment {
  const spec = SPECS[normalizeCpuName(rawName)];
  if (!spec) {
    return {
      cpu_cores: null,
      cpu_threads: null,
      cpu_generation: null,
      cpu_score: null,
      cpu_multicore_score: null,
    };
  }
  const sockets = socketCount(rawName);
  return {
    cpu_cores: spec.cores * sockets,
    cpu_threads: spec.threads * sockets,
    cpu_generation: spec.family || null,
    cpu_score: spec.score,
    cpu_multicore_score: spec.multicore_score * sockets,
  };
}

/** URL slug for a CPU page: "Intel Core i7-6700" → "core-i7-6700". */
export function slugifyCpu(cpu: string): string {
  return cpu
    .replace(/®|™|\(R\)|\(TM\)/gi, "")
    .replace(/^\s*2\s*x\s+/i, "")
    .replace(/^\s*Intel(?:\s|$)/i, "")
    .replace(/^\s*AMD(?:\s|$)/i, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function cpuVendor(cpu: string): CpuVendor {
  if (/^\s*(?:2x\s+)?Intel/i.test(cpu)) return "Intel";
  if (/^\s*(?:2x\s+)?AMD/i.test(cpu)) return "AMD";
  return "Other";
}

/** Without trademark symbols and doubled spaces. */
export function displayCpuName(cpu: string): string {
  return cpu
    .replace(/®|™|\(R\)|\(TM\)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

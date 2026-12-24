import type { Json } from '@/integrations/supabase/types';

/**
 * The one boundary between the database's `jsonb` and our types (CONTRIBUTING.md → "Engineering
 * rules"). The generated types can only call a jsonb argument or result `Json`; what it holds is
 * the function's contract, declared by T here and pinned by the function's SQL test. Use these
 * rather than ad-hoc `as unknown as` casts, so every such crossing is in one place to find.
 */
export function fromJson<T>(value: Json | null | undefined): T {
  return value as unknown as T;
}

export function toJson<T>(value: T): Json {
  return value as unknown as Json;
}

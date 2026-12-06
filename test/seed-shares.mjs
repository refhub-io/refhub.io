// LOCAL-ONLY follow-up to seed-extra.mjs: vaults shared between the demo users, for the papers
// that stand in for a library paper the reader can't see (src/lib/publicationAggregate.ts
// buildAllPublications, and library_entries() on the server).
// - alex's private "optimization theory" is shared with priya, as a viewer;
// - marcus's private "distributed consensus" is shared with alex, as an editor;
// - priya has her own, newer copy of alex's shared Adam paper, with only a title and a DOI:
//   it stands in for the paper, and its empty fields are filled from alex's copy.
import { createClient } from '@supabase/supabase-js';

const sb = createClient(
  'http://127.0.0.1:54321',
  // The stack's own key (seed.sh passes it); the old fixed one is refused by newer stacks.
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU',
  { auth: { autoRefreshToken: false, persistSession: false } },
);
const must = async (query) => {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
};

const { users } = await must(sb.auth.admin.listUsers({ perPage: 200 }));
const user = (email) => {
  const found = users.find((u) => u.email === email);
  if (!found) throw new Error(`${email} not found - run seed-local-demo.mjs first`);
  return found;
};
const alex = user('alex.chen@refhub.dev');
const priya = user('priya.raman@refhub.dev');
const marcus = user('marcus.webb@refhub.dev');
const vault = async (owner, name) => must(sb.from('vaults').select('id').eq('user_id', owner.id).eq('name', name).single());

const optimization = await vault(alex, 'optimization theory');
const consensus = await vault(marcus, 'distributed consensus');
const treemaps = await vault(priya, 'treemap variants');

await must(sb.from('vault_shares').insert([
  { vault_id: optimization.id, shared_with_user_id: priya.id, shared_with_email: priya.email, shared_with_name: 'Priya Raman', shared_by: alex.id, role: 'viewer' },
  { vault_id: consensus.id, shared_with_user_id: alex.id, shared_with_email: alex.email, shared_with_name: 'Alex Chen', shared_by: marcus.id, role: 'editor' },
]));
console.log('vault_shares 2');

// The demo copies have no library paper behind them; give one of alex's shared ones its library
// paper, as adding a paper in the app does.
// Adam, or in a database edited since it was seeded, the vault's oldest paper.
const copies = await must(sb.from('vault_publications')
  .select('id, title, authors, year, journal, doi, abstract, publication_type')
  .eq('vault_id', optimization.id).order('created_at').order('id'));
const copy = copies.find((c) => c.title === 'Adam: A Method for Stochastic Optimization') ?? copies[0];
const { id: copyId, ...fields } = copy;
const library = await must(sb.from('publications').insert({ ...fields, user_id: alex.id }).select('id').single());
await must(sb.from('vault_publications').update({ original_publication_id: library.id }).eq('id', copyId));
const shared = { original_publication_id: library.id, title: copy.title, doi: copy.doi };
await must(sb.from('vault_publications').insert({
  vault_id: treemaps.id,
  original_publication_id: shared.original_publication_id,
  title: shared.title,
  authors: [],
  doi: shared.doi,
  created_by: priya.id,
}));
console.log(`priya's own copy of "${shared.title}"`);
console.log('\ndone.');

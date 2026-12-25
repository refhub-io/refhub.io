---
title: 'RefHub: a vault-oriented, graph-aware reference manager for research collections'
tags:
  - reference management
  - research software
  - bibliographic data
  - citation networks
authors:
  - name: Velitchko Filipov
    affiliation: 1
affiliations:
  - index: 1
    name: 'Affiliation to be confirmed before submission'
date: 25 December 2026
bibliography: paper.bib
---

# Summary

RefHub is an open-source web application for managing scholarly references as
curated research collections. Researchers add papers from a DOI, BibTeX, or a
manual form; organize them in vaults; annotate them with notes and hierarchical
tags; and export their data. A paper may occur in more than one vault while its
notes and tags remain specific to that collection. This lets a researcher reuse
one bibliographic record across, for example, a reading group, a literature
review, and a public project bibliography without treating those curation
contexts as the same object.

The software also represents explicit relationships between papers. Users can
create reference, citation, or related-work links, inspect them as a graph, and
review relationship suggestions derived from Semantic Scholar before accepting
them. Vault health checks identify incomplete metadata and duplicate candidates;
enrichment is reviewable rather than automatic. Private, protected, and public
vaults support controlled sharing, viewer/editor collaboration, and public
discovery. RefHub is implemented as a React and TypeScript client with Supabase
for PostgreSQL, authentication, row-level security, and realtime updates
\cite{refhub_repository}.

# Statement of need

Reference managers commonly support collecting, organizing, citing, syncing,
and sharing references. Zotero describes collection, tag, saved-search,
bibliography, sync, and collaborative-library workflows \cite{zotero_website}.
Paperpile describes one-click collection, organization, notes and annotations,
citation writing, and shared repositories \cite{paperpile_features}. Mendeley
documents PDF and web importing together with group libraries in which members
can add references and annotate PDFs \cite{mendeley_features}. These are useful
general-purpose workflows, but a project-scale literature review also needs a
way to preserve the local rationale for including a paper, inspect links among
the included papers, and share the resulting curated set.

RefHub addresses that use case with the vault as its primary research object.
It separates bibliographic metadata from vault-local curation, makes
paper-to-paper relations first-class, and supports public vaults that can be
browsed, forked, and extended. The target users are researchers and research
teams maintaining living reading lists, survey corpora, and project
bibliographies where provenance, curation, and relationship context matter
alongside citation formatting. RefHub does not claim to replace every feature
of established managers; instead it combines reference management with
collection-specific curation and an inspectable citation-oriented graph.

# State of the field

Table 1 compares documented, public product capabilities rather than ranking
the products. The comparison is deliberately conservative: a check mark means
the cited primary source explicitly documents the capability, while a dash
means it was not assessed from the source used here. EndNote is included
because it is an established reference manager, but its official product page
returned access-control content during this evidence collection; no EndNote
feature claim is made in this manuscript until a readable official source is
archived and checked \cite{endnote_product}.

| System | Collect/import | Organize/curate | Shared collections | Explicit paper graph | Public curated vaults |
| --- | --- | --- | --- | --- | --- |
| EndNote | -- | -- | -- | -- | -- |
| Paperpile | yes | yes | yes | -- | -- |
| Zotero | yes | yes | yes | -- | -- |
| Mendeley | yes | yes | yes | -- | -- |
| RefHub | DOI, BibTeX, manual | vault-local notes and hierarchical tags | viewers/editors | references, citations, related work | yes |

RefHub's contribution is therefore not a claim that import, tags, or sharing
are new. Its specific design is the combination of collection-local curation,
reviewable graph enrichment, and shareable public vaults in an open-source web
application. The distinctions should be rechecked against current product
documentation during submission preparation, especially if a feature becomes
available in another system.

# Software design

RefHub models a publication separately from its placement in a vault. A
publication supplies common bibliographic metadata such as authors, year,
venue, DOI, abstract, and URLs. A vault placement holds the curation that is
meaningful only in a particular research context: notes, tags, reading state,
and importance. This avoids forcing a single set of annotations onto all uses
of the same paper while allowing the underlying record to be reused.

Relations are stored as explicit, typed links and visualized with a
force-directed graph. Metadata and relationship discovery use Semantic Scholar
as an external source, but suggestions are retained for user review rather
than silently modifying a vault. This trade-off favors traceability and local
curatorial judgment over automatic completeness. The health-check workflow
uses the same stance: it reports missing metadata and duplicate candidates and
offers enrichment for review.

The client uses React, TypeScript, Vite, and TanStack Query. Supabase provides
PostgreSQL storage, authentication, row-level security, and realtime
subscriptions. Access is vault-scoped, with owner, editor, and viewer roles.
This architecture keeps interactive curation in the browser while enforcing
server-side access policies, a necessary boundary for shared and public
research collections. Import and export use BibTeX, which provides a
practical interchange route with existing reference-management workflows.

![High-level RefHub system boundary: a browser client uses Supabase authentication, PostgreSQL storage protected by row-level security, and realtime subscriptions; it calls a backend API that mediates Semantic Scholar discovery and returns results for user review.](docs/figures/refhub-system-architecture.svg)

Figure 1. High-level system boundary and data flows represented in the
repository. The figure is not a deployment topology: it shows the browser,
Supabase, API, and Semantic Scholar boundaries relevant to reviewable curation.

![Conceptual RefHub data model: users own vaults; vault publications are collection-local paper placements that may follow a common publication; tags and typed paper relations attach to placements; vault shares connect a vault to a collaborator role.](docs/figures/refhub-conceptual-data-model.svg)

Figure 2. Selected conceptual relationships in RefHub's data model. This is
not an exhaustive physical schema: it highlights the separation between a
common bibliographic record and vault-local curation, plus tag, relation, and
sharing links.

# Research impact statement

RefHub has a public source repository, deployment, documentation, tests, and
a GPLv3 license \cite{refhub_repository,refhub_website}. These are
community-readiness signals, not evidence of realized scholarly impact. At the
time of this draft, the repository does not provide a verified, citable record
of external research projects, independent adopters, scholarly publications,
or usage metrics. Consequently, the authors must add verified evidence of
realized use or a concrete, reproducible near-term evaluation before JOSS
submission. This gap is material under the JOSS research-impact requirement.

# AI usage disclosure

This preparation draft used generative-AI assistance for prose drafting and
source organization. This is not yet a complete submission disclosure:
repository evidence does not establish the tools or model versions used, any
use in RefHub's source code or documentation, the scope of any assistance, or
the authors' confirmation that they reviewed and validated all AI-assisted
outputs and made the core design decisions. Before submission, the responsible
authors must replace this text with a complete, accurate JOSS disclosure that
states those details. Repository features were checked against the source tree
and user documentation; product comparison statements were restricted to
primary sources listed in `paper.bib` and the accompanying readiness report.
The submitting authors must also complete the authorship, affiliation, and
research-impact evidence.

# Acknowledgements

No financial support information has been supplied for this draft. Add any
applicable funding, institutional support, and contributor acknowledgements
before submission.

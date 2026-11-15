# Halden Assurance Policy Documents (sample, fictional)

17 Markdown documents for a RAG insurance assistant: 16 product documents and 1 glossary. Halden Assurance Company Limited and all products are fictional. Amounts are in INR except travel medical limits (USD). Tax rates are not stated in the documents because they change; keep tax rates in the rule files instead.

## Why this format (Markdown with YAML front matter)

| Choice | Reason for RAG |
|---|---|
| Markdown headings (## and ###) | Chunk on headings, so every chunk is one complete idea (eligibility, exclusions, claims) |
| Same 10 sections in every product | The same question ("waiting period?") always lands in a section with the same name, which helps filtering and evaluation |
| Numbered clauses (3.1, 4.2) | The assistant can cite the clause |
| Key Facts table at the top | One chunk holds all headline numbers for the product |
| Product name repeated in the body | A chunk still makes sense when read alone, so retrieval does not mix products |
| FAQ in Q and A pairs | Direct match to user questions |
| YAML front matter | Metadata for filtering: slug, category, doc_type |

## Product document sections

1. Product Overview
2. Key Facts at a Glance
3. Eligibility Criteria
4. Coverage and Benefits
5. Exclusions
6. Waiting Periods and Policy Term
7. Premium and Payment
8. Claims: Conditions and Required Documents
9. Policy Conditions (Agreement Terms)
10. Frequently Asked Questions

## Chunking rules for ingest

- Product documents: split on `##`. Sections 4, 5 and 8 can be long; split further by clause paragraph (`4.1`, `4.2`) with a maximum of about 350 words.
- Glossary (`doc_type: glossary`): split on `###`, one term per chunk.
- Prefix every chunk with: `Product: <product_name> | Section: <heading>` before embedding.
- Store front matter fields as chunk metadata (slug, category, doc_type, doc_id).
- `doc_type: glossary` chunks have no product, so retrieve them when the question asks "what is" or "meaning of".

## Files

See `catalog.csv` for the product list with entry ages and Sum Insured ranges. Use it to seed the products table, and to check that your rule YAML files match the documents.

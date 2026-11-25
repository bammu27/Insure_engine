#!/usr/bin/env python3
"""
Halden Assurance - Comprehensive RAG Stack Evaluation
Evaluates hybrid retrieval (FTS5 BM25 + Dense Vector) on insurance policy questions.
Saves results to backend/reports/rag_evaluation_results.json
"""

from __future__ import annotations
import sys, os, json, math, time
from pathlib import Path
from datetime import datetime

BASE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BASE_DIR))

from app.db.session import SessionLocal
from app.rag.retriever import search_hybrid
from app.rag.embedder import embed_query

# ===========================================================================
# BENCHMARK QUERIES  (query, expected product slug keywords, expected heading keywords)
# ===========================================================================
BENCHMARK = [
    # (query, [expected product slugs], [heading keywords that should appear in top-K])
    ("what is the waiting period for pre-existing disease",
     ["clearview-health-individual", "clearview-family-floater", "silverline-senior"],
     ["waiting period", "exclusions", "pre-existing"]),

    ("cataract surgery coverage limit",
     ["clearview-health-individual", "clearview-family-floater", "silverline-senior"],
     ["cataract", "coverage", "day care"]),

    ("engine damage exclusion in car policy",
     ["roadwise-private-car"],
     ["exclusion", "engine", "mechanical"]),

    ("compulsory deductible for private car",
     ["roadwise-private-car"],
     ["deductible", "premium", "own damage"]),

    ("death benefit sum insured term life",
     ["anchor-term-life"],
     ["death benefit", "sum insured", "life assured"]),

    ("roadside assistance add-on for car",
     ["roadwise-private-car", "roadwise-two-wheeler"],
     ["roadside", "assistance", "add-on"]),

    ("two wheeler insurance premium calculation",
     ["roadwise-two-wheeler"],
     ["premium", "two-wheeler", "own damage"]),

    ("critical illness cover diagnosis benefit",
     ["lifeguard-critical-illness"],
     ["critical illness", "diagnosis", "benefit"]),

    ("cyber insurance online fraud coverage",
     ["netguard-personal-cyber"],
     ["cyber", "fraud", "online"]),

    ("home insurance fire and theft protection",
     ["keystone-home-shield"],
     ["fire", "theft", "home", "property"]),

    ("travel insurance trip cancellation refund",
     ["wayfarer-international-travel"],
     ["cancellation", "trip", "travel"]),

    ("crop insurance for drought and flood loss",
     ["harvest-shield-crop"],
     ["crop", "drought", "flood", "loss"]),

    ("personal accident cover disability benefit",
     ["sentinel-personal-accident"],
     ["accident", "disability", "permanent"]),

    ("ULIP unit linked investment plan",
     ["summit-wealth-builder"],
     ["unit linked", "fund", "investment"]),

    ("senior citizen health insurance waiting period",
     ["silverline-senior-health"],
     ["senior", "waiting", "pre-existing"]),

    ("child education plan survival benefit",
     ["brightpath-child-education"],
     ["child", "education", "survival"]),

    ("cashless hospitalization network hospital",
     ["clearview-health-individual", "clearview-family-floater", "silverline-senior"],
     ["cashless", "network", "hospital"]),

    ("zero depreciation car insurance add-on",
     ["roadwise-private-car"],
     ["zero depreciation", "add-on", "depreciation"]),

    ("savings plan endowment maturity benefit",
     ["evergreen-savings-endowment"],
     ["savings", "maturity", "endowment"]),

    ("retirement income annuity plan",
     ["horizon-retirement-income"],
     ["retirement", "annuity", "income"]),
]

K_VALUES = [1, 3, 5]


def cosine_sim(v1, v2):
    dot = sum(a * b for a, b in zip(v1, v2))
    n1 = math.sqrt(sum(a * a for a in v1))
    n2 = math.sqrt(sum(b * b for b in v2))
    return dot / (n1 * n2) if (n1 and n2) else 0.0


def evaluate():
    db = SessionLocal()
    results = []
    per_k_hits = {k: 0 for k in K_VALUES}
    per_k_total = {k: 0 for k in K_VALUES}
    mrr_sum = 0.0
    rr_count = 0
    semantic_sims = []

    print(f"\n{'='*70}")
    print("  HALDEN ASSURANCE RAG STACK EVALUATION")
    print(f"  {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"{'='*70}\n")

    for idx, (query, expected_slugs, heading_kws) in enumerate(BENCHMARK, 1):
        t0 = time.time()
        retrieved = search_hybrid(db, query, top_k=max(K_VALUES))
        elapsed = time.time() - t0

        # Hit@K metrics
        hit_ranks = {}
        first_hit_rank = None
        for rank, r in enumerate(retrieved, 1):
            is_hit = any(slug in r["product_slug"] for slug in expected_slugs)
            if is_hit:
                if first_hit_rank is None:
                    first_hit_rank = rank
                hit_ranks[rank] = True

        for k in K_VALUES:
            top_k_hits = sum(1 for r in hit_ranks if r <= k)
            if top_k_hits > 0:
                per_k_hits[k] += 1
            per_k_total[k] += 1

        # MRR
        rr = (1.0 / first_hit_rank) if first_hit_rank else 0.0
        mrr_sum += rr
        rr_count += 1

        # Heading keyword precision (does top-1 contain expected heading keywords?)
        top_heading = (retrieved[0]["heading_path"] + " " + retrieved[0]["text"] if retrieved else "").lower()
        kw_hits = sum(1 for kw in heading_kws if kw.lower() in top_heading)
        kw_precision = round(kw_hits / len(heading_kws), 3) if heading_kws else 0.0

        # Semantic similarity between query and top chunk
        q_emb = embed_query(query)
        if retrieved:
            from app.rag.embedder import embed_texts
            chunk_emb = embed_texts([retrieved[0]["text"]])[0]
            sem_sim = round(cosine_sim(q_emb, chunk_emb), 4)
        else:
            sem_sim = 0.0
        semantic_sims.append(sem_sim)

        result = {
            "query": query,
            "expected_slugs": expected_slugs,
            "retrieved_slugs": [r["product_slug"] for r in retrieved],
            "top_heading": retrieved[0]["heading_path"] if retrieved else "N/A",
            "rr": round(rr, 4),
            "kw_precision": kw_precision,
            "semantic_similarity": sem_sim,
            "retrieval_latency_ms": round(elapsed * 1000, 1),
            "hit_at_k": {str(k): bool(per_k_hits[k] >= per_k_total[k]) for k in K_VALUES},
            "scores": [round(r["score"], 5) for r in retrieved[:3]],
        }
        results.append(result)

        status = "✓" if first_hit_rank and first_hit_rank <= 3 else ("~" if first_hit_rank else "✗")
        print(f"  [{idx:02d}/{len(BENCHMARK)}] {status} Q: {query[:55]:<55}")
        print(f"       Top: {retrieved[0]['product_slug']:40s}  RR={rr:.2f}  Sem={sem_sim:.3f}  KWP={kw_precision:.2f}  {elapsed*1000:.0f}ms")

    db.close()

    # Aggregate metrics
    hit_at_k = {k: round(per_k_hits[k] / per_k_total[k], 4) for k in K_VALUES}
    mrr = round(mrr_sum / rr_count, 4)
    avg_semantic_sim = round(sum(semantic_sims) / len(semantic_sims), 4)

    summary = {
        "evaluation_timestamp": datetime.now().isoformat(),
        "total_queries": len(BENCHMARK),
        "metrics": {
            "MRR": mrr,
            "Hit_Rate_at_1": hit_at_k[1],
            "Hit_Rate_at_3": hit_at_k[3],
            "Hit_Rate_at_5": hit_at_k[5],
            "avg_semantic_similarity": avg_semantic_sim,
        },
        "query_results": results,
    }

    print(f"\n{'='*70}")
    print("  SUMMARY METRICS")
    print(f"{'='*70}")
    print(f"  Total Queries     : {len(BENCHMARK)}")
    print(f"  MRR               : {mrr:.4f}")
    print(f"  Hit Rate @ 1      : {hit_at_k[1]:.4f} ({per_k_hits[1]}/{per_k_total[1]})")
    print(f"  Hit Rate @ 3      : {hit_at_k[3]:.4f} ({per_k_hits[3]}/{per_k_total[3]})")
    print(f"  Hit Rate @ 5      : {hit_at_k[5]:.4f} ({per_k_hits[5]}/{per_k_total[5]})")
    print(f"  Avg Semantic Sim  : {avg_semantic_sim:.4f}")
    print(f"{'='*70}\n")

    # Save report
    out_dir = BASE_DIR / "reports"
    out_dir.mkdir(exist_ok=True)
    out_path = out_dir / "rag_evaluation_results.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2, default=str)
    print(f"  Results saved to: {out_path}\n")
    return summary


if __name__ == "__main__":
    evaluate()

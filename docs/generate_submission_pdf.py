#!/usr/bin/env python3
"""Generate docs/TripSphere_Submission_Priyanshu_Dangi.pdf (stdlib only).

Contains only verified facts. Screenshots/live-URL sections are marked
pending until a browser + hosting accounts are available — never fabricated.
Run: python3 docs/generate_submission_pdf.py
"""
import os

LINES = [
    ("TripSphere - Submission", 20), ("Travel Search, Hotel Inventory & Reservation Platform", 13),
    ("Developer: Priyanshu Dangi | Project 11, Orion LMS | 15 assessments, 1500 points", 11), ("", 11),
    ("VERIFIED LOCALLY (2026-12-20)", 14),
    ("- Next.js frontend: landing, search, property, checkout with hold countdown,", 11),
    ("  traveler / property manager / support / admin workspaces; build passes, 9 routes 200.", 11),
    ("- Express API /api/v1: auth, RBAC, holds, reservations, sandbox payment,", 11),
    ("  cancellation/refund, manager/support/admin. Tests: 17/17 passed.", 11),
    ("- Capstone: 10 concurrent holds for last room -> exactly 1 succeeds;", 11),
    ("  half-open nights; expired holds release; late payment -> compensation refund.", 11),
    ("- Python pricing (Decimal only): 49/49 pytest; benchmark median 26,452 quotes/sec.", 11),
    ("- FastAPI search (explainable ranking): 15/15 pytest.", 11),
    ("- Prisma schema 39 models; migration SQL with btree_gist exclusion constraint;", 11),
    ("  idempotent seed 12 destinations / 40 synthetic properties.", 11),
    ("- End-to-end flow verified live: login-search-quote-hold-reserve-pay-cancel.", 11), ("", 11),
    ("AUTHORED, NOT YET EXECUTED (no Docker/GitHub/browser in build VM)", 14),
    ("- Docker Compose stack, GitHub Actions CI, Playwright 4-role journeys.", 11),
    ("- Prisma migrate/seed against live PostgreSQL.", 11), ("", 11),
    ("PENDING USER ACCOUNTS (hosting cost so far: Rs 0)", 14),
    ("- GitHub repo push: github.com/priyanshudangi011/tripsphere", 11),
    ("- Permanent free deployment, HTTPS, backups (plan: docs/DEPLOYMENT.md).", 11),
    ("- Screenshots: pending Chromium visual QA - not fabricated.", 11), ("", 11),
    ("DEMO ACCOUNTS (synthetic, password Demo@1234)", 14),
    ("traveler@ / manager@ / support@ / admin@tripsphere.demo", 11), ("", 11),
    ("Full detail: README.md, ARCHITECTURE.md, docs/ASSESSMENT_TRACEABILITY_REPORT.md,", 11),
    ("docs/TEST_RESULTS.md, docs/openapi.yaml, Postman collection.", 11),
    ("All inventory/reviews/payments are synthetic demo data.", 11),
]

def esc(s): return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

def build(path):
    content, y = [], 800
    for text, size in LINES:
        if text: content.append(f"BT /F1 {size} Tf 50 {y} Td ({esc(text)}) Tj ET")
        y -= size + 8
    stream = "\n".join(content).encode()
    objs = [b"<< /Type /Catalog /Pages 2 0 R >>", b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
            b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
            b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    out, offsets = bytearray(b"%PDF-1.4\n"), []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out)); out += f"{i} 0 obj\n".encode() + o + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n".encode()
    for off in offsets: out += f"{off:010d} 00000 n \n".encode()
    out += f"trailer << /Size {len(objs)+1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    open(path, "wb").write(out); print("wrote", path, len(out), "bytes")

if __name__ == "__main__":
    build(os.path.join(os.path.dirname(os.path.abspath(__file__)), "TripSphere_Submission_Priyanshu_Dangi.pdf"))

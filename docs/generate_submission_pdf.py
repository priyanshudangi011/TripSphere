#!/usr/bin/env python3
"""Generate the TripSphere evaluator report from captured Chromium evidence."""

from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import Paragraph

DOCS = Path(__file__).resolve().parent
SCREENSHOTS = DOCS / "evidence" / "screenshots"
OUTPUT = DOCS / "TripSphere_Submission_Priyanshu_Dangi.pdf"
REPO = "https://github.com/priyanshudangi011/TripSphere"
DEMO = "https://seasons-containing-conservation-katie.trycloudflare.com"
WIDTH, HEIGHT = A4
LEFT, RIGHT = 46, WIDTH - 46
NAVY = colors.HexColor("#112944")
TEAL = colors.HexColor("#08738C")
MUTED = colors.HexColor("#476078")
RULE = colors.HexColor("#DDE7ED")
SURFACE = colors.HexColor("#F0F6F8")
BODY = ParagraphStyle("body", fontName="Helvetica", fontSize=10.5, leading=15, textColor=NAVY, alignment=TA_LEFT)
SMALL = ParagraphStyle("small", parent=BODY, fontSize=9, leading=12, textColor=MUTED)


def paragraph(pdf, text, y, style=BODY, x=LEFT, width=RIGHT - LEFT):
    block = Paragraph(text, style)
    _, height = block.wrap(width, HEIGHT)
    block.drawOn(pdf, x, y - height)
    return y - height


def page(pdf, title, intro):
    pdf.setFillColor(TEAL)
    pdf.setFont("Helvetica-Bold", 9)
    pdf.drawString(LEFT, HEIGHT - 42, "TRIPSPHERE  /  ORION LMS PROJECT 11")
    pdf.setStrokeColor(RULE)
    pdf.line(LEFT, HEIGHT - 54, RIGHT, HEIGHT - 54)
    pdf.setFillColor(NAVY)
    pdf.setFont("Helvetica-Bold", 25)
    pdf.drawString(LEFT, HEIGHT - 92, title)
    return paragraph(pdf, escape(intro), HEIGHT - 108)


def footer(pdf):
    pdf.setStrokeColor(RULE)
    pdf.line(LEFT, 49, RIGHT, 49)
    pdf.setFillColor(MUTED)
    pdf.setFont("Helvetica", 8)
    pdf.drawString(LEFT, 33, "Priyanshu Dangi  /  Evaluation evidence  /  21 December 2026")
    pdf.drawRightString(RIGHT, 33, str(pdf.getPageNumber()))
    pdf.showPage()


def subheading(pdf, title, y):
    pdf.setFont("Helvetica-Bold", 13)
    pdf.setFillColor(TEAL)
    pdf.drawString(LEFT, y - 13, title)
    return y - 24


def link(pdf, title, href, y):
    return paragraph(pdf, f'<link href="{escape(href)}" color="#08738C"><u>{escape(title)}</u></link>', y) - 6


def screenshot(pdf, file, title, caption, y, max_height=255):
    target = SCREENSHOTS / file
    source = ImageReader(str(target))
    image_width, image_height = source.getSize()
    factor = min((RIGHT - LEFT) / image_width, max_height / image_height)
    width, height = image_width * factor, image_height * factor
    y = subheading(pdf, title, y)
    pdf.drawImage(source, LEFT, y - height, width=width, height=height)
    pdf.setStrokeColor(RULE)
    pdf.rect(LEFT, y - height, width, height, stroke=1, fill=0)
    return paragraph(pdf, escape(caption), y - height - 8, SMALL) - 17


def result_rows(pdf, rows, y):
    for name, evidence in rows:
        bottom = y - 34
        pdf.setFillColor(SURFACE)
        pdf.roundRect(LEFT, bottom, RIGHT - LEFT, 30, 4, fill=1, stroke=0)
        paragraph(pdf, f"<b>{escape(name)}</b>", y - 10, SMALL, LEFT + 10, 155)
        paragraph(pdf, escape(evidence), y - 10, SMALL, LEFT + 169, RIGHT - LEFT - 178)
        y = bottom - 4
    return y


def architecture(pdf, y):
    labels = [("Browser", "HTTPS"), ("Next.js", "Web and API proxy"), ("Express", "Booking rules"), ("PostgreSQL", "Persistent state")]
    step, box_width, box_height = 130, 113, 53
    for i, (title, subtitle) in enumerate(labels):
        x = LEFT + i * step
        pdf.setFillColor(SURFACE)
        pdf.roundRect(x, y - box_height, box_width, box_height, 6, fill=1, stroke=0)
        paragraph(pdf, f"<b>{title}</b><br/>{subtitle}", y - 12, BODY, x + 10, box_width - 15)
        if i < len(labels) - 1:
            center = y - box_height / 2
            tip = x + step - 3
            pdf.setStrokeColor(TEAL)
            pdf.line(x + box_width + 2, center, tip, center)
            pdf.line(tip, center, tip - 4, center + 3)
            pdf.line(tip, center, tip - 4, center - 3)
    return y - box_height - 16


def build():
    pdf = Canvas(str(OUTPUT), pagesize=A4, pageCompression=1)
    pdf.setTitle("TripSphere | Orion LMS Submission")
    pdf.setAuthor("Priyanshu Dangi")

    y = page(pdf, "TripSphere submission", "Travel Search, Hotel Inventory & Reservation Platform. Handbook v1.0, Project 11.")
    y = subheading(pdf, "Evaluator links", y - 24)
    y = link(pdf, "Open the temporary HTTPS demo", DEMO, y)
    y = link(pdf, "Verify the public API health endpoint", DEMO + "/api/v1/health", y)
    y = link(pdf, "GitHub repository and commit history", REPO, y)
    y = link(pdf, "Passing GitHub Actions and staging smoke checks", REPO + "/actions/runs/50771984257", y)
    y = link(pdf, "OpenAPI and Postman collection", REPO + "/tree/main/docs", y)
    y = paragraph(pdf, "The public demo uses private evaluator credentials, synthetic properties and sandbox payments. "
                     "The HTTPS address depends on the local host and tunnel remaining available.", y - 4)
    y = subheading(pdf, "Verification and operating evidence", y - 20)
    y = result_rows(pdf, [
        ("HTTP and PostgreSQL", "17 API tests and 6 PostgreSQL capstone tests passed."),
        ("Python services", "49 pricing and 15 search tests passed."),
        ("Frontend verification", "2 component tests and 6 Chromium journeys passed."),
        ("Newman", "53 requests and 53 assertions passed."),
        ("Backup and restore", "Encrypted archive restored. Data checksums matched."),
    ], y)
    y = subheading(pdf, "Completion boundaries", y - 10)
    paragraph(pdf, "Permanent zero-cost hosting and managed monitoring remain open. Email, hotel inventory "
                   "provider data, and map coordinates are synthetic. The source repository records the status "
                   "of every assessment and the remaining review and dependency-audit work.", y)
    footer(pdf)

    y = page(pdf, "Architecture and capstone", "Inventory, holds, payment state and outbox events share a PostgreSQL transaction.")
    y = architecture(pdf, y - 20)
    y = paragraph(pdf, "Express sends authoritative nightly rates and occupancy to Decimal pricing, supplies live "
                       "availability to FastAPI ranking and receives signed sandbox callbacks. A BullMQ worker "
                       "reads pending outbox events from the same PostgreSQL database.", y) - 16
    y = subheading(pdf, "Evidence captured against real PostgreSQL", y)
    y = result_rows(pdf, [
        ("Last-room race", "10 requests across 2 travelers. One hold, nine rejected."),
        ("Date allocations", "Database rejected overlap. Adjacent stays succeeded."),
        ("Hold expiry", "Inventory returned even with the worker unavailable."),
        ("Payment verification", "Failed payment stayed unconfirmed. Mismatch returned 409."),
        ("Late callback", "Concurrent delivery recorded one compensation refund."),
        ("Cancellation failure", "Database write failure rolled back. Retry refunded once."),
        ("Worker interruption", "Pending event delivered once after worker restart."),
        ("Timezone boundary", "Local day cutoff and DST conversion assertions passed."),
    ], y)
    y = subheading(pdf, "Persistence trade-off", y - 10)
    paragraph(pdf, "The runtime stores domain records by collection and entity key, with relational physical-room "
                   "assignments protected by a PostgreSQL exclusion constraint. A shared advisory lock serializes "
                   "multi-entity changes for the evaluator workload. The original normalized schema remains in "
                   "source control alongside the runtime migration.", y)
    footer(pdf)

    screens = [
        ("Browse and shortlist", "Destination, date and property selection in Chromium.", [
            ("01-home.png", "Homepage", "Destination search, interactive dates and traveler/room counts."),
            ("02-search.png", "Search results", "Goa inventory, filters and compare controls."),
        ]),
        ("Select and hold a stay", "Property details and the server-managed hold.", [
            ("03-property.png", "Property details", "Illustrative photography, gallery, room options and booking access."),
            ("04-hold.png", "Sandbox checkout", "Server hold countdown and authoritative price breakdown."),
        ]),
        ("Traveler workspace", "Successful retry after simulated payment failure and the persisted itinerary.", [
            ("05-confirmation.png", "Confirmed reservation", "Reference, stay dates and sandbox amount paid."),
            ("06-traveler.png", "My trips", "Traveler-owned reservations with details and cancellation actions."),
        ]),
        ("Property manager workspace", "Assigned property bookings and date-specific inventory controls.", [
            ("08-manager.png", "Manager overview", "Booking metrics, revenue and occupancy figures."),
            ("09-inventory.png", "Inventory calendar", "Editable date cells with actual availability and nightly rates."),
        ]),
        ("Support and administration", "Distinct roles authenticated against the live booking API.", [
            ("10-support.png", "Support console", "Reference lookup and server-masked traveler contact information."),
            ("11-admin.png", "Platform administrator", "Platform view leading to user and property approval controls."),
        ]),
    ]
    for title, intro, images in screens:
        y = page(pdf, title, intro) - 19
        for file, image_title, caption in images:
            y = screenshot(pdf, file, image_title, caption, y)
        footer(pdf)

    y = page(pdf, "Mobile homepage", "Chromium 390 px viewport. The browser test checked for horizontal overflow.")
    screenshot(pdf, "07-mobile-home.png", "Mobile search", "Responsive navigation, hero and date-search controls.", y - 18, 525)
    footer(pdf)
    pdf.save()
    print(f"Wrote {OUTPUT.name} with 8 pages")


if __name__ == "__main__":
    build()

#!/usr/bin/env python3
"""Rebuilds private/admin/admin-guide.pdf (the admin guide shown on the admin page, Marketing & tools).

Run from the repo root:  python3 scripts/build_admin_guide.py
(needs `pip install reportlab`). Edit the content below, re-run, and commit
the regenerated PDF. Package figures must match lib/constants.ts.
"""
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.enums import TA_LEFT
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, ListFlowable, ListItem,
    Table, TableStyle, HRFlowable, CondPageBreak,
)
from reportlab.lib import colors

NAVY = colors.HexColor("#191B41")
GOLD = colors.HexColor("#B8935A")
GOLD_LIGHT = colors.HexColor("#D4AF6A")
INK = colors.HexColor("#2A2E3A")
MUTED = colors.HexColor("#5B6270")
CALLOUT_BG = colors.HexColor("#FBF6EC")

styles = getSampleStyleSheet()

title_style = ParagraphStyle(
    "TitleCIM", parent=styles["Title"], textColor=NAVY, fontName="Helvetica-Bold",
    fontSize=20, leading=24, spaceAfter=2, alignment=TA_LEFT,
)
subtitle_style = ParagraphStyle(
    "Subtitle", parent=styles["Normal"], textColor=GOLD, fontName="Helvetica-Bold",
    fontSize=13, leading=16, spaceAfter=10,
)
body_style = ParagraphStyle(
    "Body", parent=styles["Normal"], textColor=INK, fontName="Helvetica",
    fontSize=10, leading=14, spaceAfter=6,
)
h2_style = ParagraphStyle(
    "H2", parent=styles["Normal"], textColor=NAVY, fontName="Helvetica-Bold",
    fontSize=13, leading=16, spaceBefore=12, spaceAfter=4, keepWithNext=1,
)
h3_style = ParagraphStyle(
    "H3", parent=styles["Normal"], textColor=NAVY, fontName="Helvetica-Bold",
    fontSize=10.5, leading=13, spaceBefore=8, spaceAfter=3, keepWithNext=1,
)
bullet_style = ParagraphStyle(
    "Bullet", parent=body_style, spaceAfter=4, leading=13,
)
callout_heading_style = ParagraphStyle(
    "CalloutHeading", parent=styles["Normal"], textColor=NAVY, fontName="Helvetica-Bold",
    fontSize=11, leading=14, spaceAfter=4,
)
callout_body_style = ParagraphStyle(
    "CalloutBody", parent=styles["Normal"], textColor=INK, fontName="Helvetica",
    fontSize=9.5, leading=13.5,
)
small_muted_style = ParagraphStyle(
    "SmallMuted", parent=styles["Normal"], textColor=MUTED, fontName="Helvetica",
    fontSize=9, leading=12.5, spaceAfter=4,
)


def bullets(items):
    return ListFlowable(
        [ListItem(Paragraph(t, bullet_style), spaceAfter=2) for t in items],
        bulletType="bullet", start="•", bulletColor=GOLD, bulletFontSize=9,
        leftIndent=14,
    )


def callout(heading, body_paragraphs):
    inner = [Paragraph(heading, callout_heading_style)]
    for p in body_paragraphs:
        inner.append(Paragraph(p, callout_body_style))
    t = Table([[inner]], colWidths=[165 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CALLOUT_BG),
        ("BOX", (0, 0), (-1, -1), 0.75, GOLD_LIGHT),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    return t


story = []

from reportlab.platypus import Image
LOGO_H = 26 * mm
LOGO_W = LOGO_H * 370 / 575
header = Table(
    [[[Paragraph("Coach In Mind", title_style),
       Paragraph("Admin Guide — running Club 2 Coach day to day", subtitle_style)],
      Image("public/coach-in-mind-logo.png", width=LOGO_W, height=LOGO_H)]],
    colWidths=[165 * mm - LOGO_W - 6 * mm, LOGO_W + 6 * mm],
)
header.setStyle(TableStyle([
    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("ALIGN", (1, 0), (1, 0), "RIGHT"),
    ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
]))
story.append(header)
story.append(Spacer(1, 6))
story.append(Paragraph(
    "For the admin only. It covers a normal day, the Matches screen (the part that matters most), "
    "and what each tab is for. Figures match the app: a club pack is 3 introductions for $100 from August to January and $60 (40% off) from February to July (a $60 pack covers 2 introductions from 1 August unless the club pays the $40 difference; the app enforces this when introductions are made; the club ticks a box to accept it when paying, the date is saved, and both show on the Matches screen and in the vacancy details under Pricing), and the "
    "club's first introduction is free; one coach credit is 30 days in front of clubs and up to 3 introductions; "
    "a club advert runs 90 days.", body_style))

story.append(Paragraph("A normal day", h2_style))
story.append(bullets([
    "<b>Overview</b> — start here. It is the first tab and opens by default. <b>What's happening</b> shows coaches and vacancies live, introductions made, roles filled and invitations sent, plus the mail-out status. "
    "The <b>To do</b> list below it says what needs you (unpaid items, matches to approve, vacancies or coaches not yet introduced, clubs sitting on an unanswered introduction for over 14 days, support questions, new sign-ups, postcode conflicts, and mail-out steps such as switching auto-send on, planning the next round once a mail-out finishes, or sending the finish-your-profile email). Each item has a button that opens the right tab. When nothing needs you it says so.",
    "<b>Unpaid</b> — anything waiting for payment or a top-up. Mark paid or gift an introduction when it's right to.",
    "<b>Matches</b> — approve or reject new suggestions (below). Opening this tab also runs the auto-match, so new suggestions appear by themselves.",
    "<b>Support</b> and <b>People</b> — reply to queries; the People tab shows how many new sign-ups there are.",
    "<b>Map</b> (Marketing &amp; tools) — if it says \"to check\", a club has posted two different postcodes and needs your decision.",
]))

story.append(Paragraph("The Matches screen", h2_style))
story.append(Paragraph(
    "Each advertised vacancy is a card. Under it are the coaches Coach In Mind suggests, each with a match %. "
    "A pending suggestion is invisible to the coach and the club until you approve it.", body_style))
story.append(Paragraph("Before you approve — check the match", h3_style))
story.append(bullets([
    "Press <b>Why this match</b> under the coach's name. It shows the score for each criterion (accreditation, ability, "
    "competition level, age group, geography, indicative pay, gender), the coach's regions and postcode, the club's region "
    "and postcode, the distance once distance matching is on, and the date the coach's activation ends.",
    "Look at geography and the two postcodes first, then the activation end date. A coach whose activation ends in a few days may not be around.",
    "Age group and pay can flatter a score: a coach may only choose up to two age groups, and \"negotiable\" only counts when a pay figure was entered.",
    "If anything is unclear, contact the coach (email is on their listing) before approving.",
]))
story.append(Paragraph("What the buttons do", h3_style))
story.append(bullets([
    "<b>Approve</b> (or <b>Share this match</b> on a coach who isn't yet suggested) — contact details are shared both ways straight away. "
    "Both people get a \"you've been matched\" email telling them to sign in. If it is the club's first introduction, the club's one-month contact window starts. "
    "No payment is taken at this point: payment is handled by the club's pack and the coach's credit. The match then shows <b>Approved by you</b>.",
    "<b>Reject</b> — removes a suggestion. Nobody is told.",
    "<b>Undo</b> (on a shared match) — takes the introduction back. Both people lose access to each other's details; there is no email. "
    "The coach's credit comes back (if their 30 days haven't run out), and the club's slot is freed. Use it only for clear mistakes, not to swap coaches.",
    "<b>Re-run auto-match now</b> — looks for new suggestions straight away.",
    "<b>Customise loading</b> — changes the scoring weights for that one vacancy only. The club doesn't see it.",
]))
story.append(Paragraph("After an introduction", h3_style))
story.append(bullets([
    "No further coach is offered for a vacancy until the club says whether the last introduction worked out (filled or not filled). The card shows \"Waiting on the club\" until then.",
    "About a week after an introduction the coach is asked \"Did you take the role?\" and the club is asked \"Did you fill the role?\", both by email and in the app. Each is emailed once.",
    "<b>Red flag:</b> \"Coach says hired — club says not filled\" means the two answers disagree. Look into it before approving more.",
    "<b>Amber flag:</b> \"Club says filled — coach says not hired\" is the reverse mismatch (the club may have appointed someone else). Neither flag blocks anything; they point you at cases to look into.",
    "<b>Amber flag:</b> a club that has said \"not filled\" twice or more. Check before approving another.",
    "An advert and its introductions are for the one role advertised (see the Terms). You may decline further introductions where an introduction looks misused.",
]))

story.append(callout(
    "Auto-approve and the minimum score",
    [
        "Tick <b>Fully automate matching</b> and top matches are shared without your review. Under it, set <b>Only if the match is at least __ %</b> "
        "(70% by default). A match at or above that shares automatically and is labelled <b>Auto</b>; a lower one comes to you as a suggestion, as normal.",
        "With around 30 coaches, scores will often be modest, so a high minimum sends most matches back to you. Approve by hand for a while, "
        "note the scores you're comfortable with, then turn automation on with the minimum set just below them. You can set the number before ticking the box.",
    ],
))
story.append(Spacer(1, 4))

story.append(Paragraph("What each tab is for", h2_style))
story.append(Paragraph("Operations", h3_style))
story.append(bullets([
    "<b>Unpaid</b> — listings, vacancies and top-up requests waiting for payment.",
    "<b>Overview</b> — the first tab: a what's-happening summary, the to-do list described above, then the full applications, matches and filled-roles lists.",
    "<b>Matches</b> — described above.",
    "<b>Loading</b> — the scoring weights (how much each criterion counts), and the switch for using real distance between postcodes (off at present).",
    "<b>Listings</b> — every coach listing and club vacancy, <b>newest first</b>, with old edited copies (superseded) and deleted rows at the bottom. "
    "The full detail of a vacancy (pay, ability, age groups, region, overview and the pricing line) is on the <b>People</b> tab, under that person.",
    "<b>Clubs</b> — the club directory with contact emails and outreach status.",
    "<b>Admins</b> — admin PINs and the card payments switch. Some actions need the master PIN.",
    "<b>Support</b> — queries from users; mark them resolved when done.",
    "<b>People</b> — everyone who has signed up, with a count of new sign-ups. Open a person to see everything they have placed, including a club's vacancy in full "
    "and what they paid, the price shown, and when they accepted the price terms.",
    "<b>Payments</b> — payments received and refunds, both products. A $0 entry is a free introduction: a club's reads \"Free first introduction (automatic)\".",
]))
story.append(Paragraph("Marketing &amp; tools", h3_style))
story.append(bullets([
    "<b>Promos</b> — free first introductions and referral rewards.",
    "<b>Invites</b> — the coach invitation mail-out (sent a few at a time, with a daily limit and a one-off reminder to coaches who haven't responded) and club invitations. The tab opens with a status box (emails sent in the last 24 hours, round 2 still to send, new invitations waiting, and whether automatic sending is ON). Controls sit in collapsible groups: Sending, Coach list, Follow-up emails and No thanks for coaches, and Where and how much, Club list, Test emails and results and Club no thanks for clubs. "
    "Emails are in the CIM voice and signed by the Coach In Mind team. When someone replies \"no thanks\", enter their address in the \"Never email\" box (coaches or clubs): they are removed and sent one short confirmation (\"You're off our list\"). It is never sent twice. To add someone by hand, use \"Add one coach by hand\" (email, optional name and state) or, for clubs, \"Add or change a club contact by hand\" (club name, email, optional region): the club is found by name or created, and a new email replaces the old one unless you tick \"second contact\", which keeps the main contact and adds another person who is emailed and reminded separately (a \"no thanks\" from either stops both). They join the normal send queue; people already signed up or already listed are skipped with a message.",
    "<b>Invites: club email versions.</b> Every new club invitation now uses version C (\"Unsure of the quality of coach you are about to interview?\"). Clubs emailed earlier keep the version they were sent (A \"Have you filled all your coaching roles?\" or B \"What is your time worth?\"), so <b>Show results</b> under \"Which email works better?\" still compares emailed, signed up, sign-up rate and no thanks per version. The club reminder and club round 2 emails use the same quality-of-coach angle. Use the <b>Send club test</b> buttons (A / B / C) to read each version. ",
    "<b>Invites: which states.</b> Under Where and how much, tick the states to invite (Victoria is on by default, Tasmania can be added). Regions are grouped under each state heading, and the club list dropdown only controls which state's clubs you are looking at.",
    "<b>Invites: round 2.</b> A refreshed email (\"Sort your coaching role before Christmas\") goes to everyone invited at least 4 days ago who has not signed up and has not said no thanks, using the places left in each hourly run so sending never goes quiet. The status box shows how many are still to send. Automatic sending switches itself off when everything is done.",
    "<b>Club badge.</b> A club earns \"Recruits through Coach In Mind\" by following the process (approved introductions, with no introduction left without an outcome for more than 14 days). The club can download it from its page, and coaches see it next to that club. It reflects process only, not coach quality.",
    "<b>Invites: add by hand.</b> Add a coach, a club contact, or a club's optional second contact from the Invites tab. A no thanks stops the whole club.",
    "<b>Invites: \"Clubs are looking\" email.</b> A one-off email you send yourself to people who signed up but still have no coach, club or mentor profile: "
    "clubs are looking, and without a profile we can't match them. Press <b>How many would get it?</b> first (the send button stays grey until you do), then <b>Send test to me</b>, then "
    "<b>Send to next 40</b> (it asks you to confirm), and repeat until none are waiting. It skips admins, anyone who said no thanks, anyone nudged in the last 2 days, "
    "and anyone who has already had it, so nobody gets it twice.",
    "<b>Announcements</b> — banners shown to users.",
    "<b>Map</b> — hot spots by postcode (coaches, clubs, mentors in three colours). Above the map, \"Clubs with different postcodes\": "
    "pick the right postcode or type another, then confirm. <b>Once confirmed, a club's postcode is locked</b> and the app can never change it again; "
    "the club's vacancies are updated to it.",
    "<b>Admin guide</b> — this guide.",
]))
story.append(Paragraph("Buttons at the top of the page", h3_style))
story.append(bullets([
    "<b>Share</b> copies a ready-to-paste email introducing Coach In Mind; <b>Text sign-up link</b> sends the sign-up link; "
    "<b>Share flyer</b> shares the printable flyer; <b>Show QR code</b> opens a full-screen QR code (with the logo) that people can scan to reach the sign-up page. Press Close or Esc to return.",
]))

story.append(callout(
    "Free first introductions: nothing for you to approve",
    [
        "A club claims its own free first introduction with the green <b>Claim free introduction</b> button on a draft vacancy. It is one per club, not one per vacancy, "
        "so a second vacancy from a club that has already used it is charged as normal. Coaches have no automatic free introduction: theirs is the founding offer only, while places last.",
        "Anyone on <b>Unpaid</b> has not used one yet (a claimed one shows as paid and active with a $0 payment). If you want to give someone a free introduction yourself, use <b>Gift free</b> on their row. That is your call alone.",
    ],
))
story.append(Spacer(1, 4))
story.append(callout(
    "If an email says \"PAYMENT NOT RECORDED\"",
    [
        "It means Stripe took a payment but the app couldn't mark the listing paid, so the customer may still see \"payment outstanding\" and pay again. The email names the customer, amount, listing and error. "
        "Stripe retries for a few days, so the same alert can repeat.",
        "To fix it, do <b>one</b> of these, not both: in Stripe go to Workbench &gt; Webhooks &gt; your endpoint &gt; Event deliveries, open the failed <i>checkout.session.completed</i> and press <b>Resend</b>; "
        "or on the <b>Unpaid</b> tab press <b>Mark paid</b> on the listing (check the introductions and amount first). Doing both records the payment twice. "
        "If the customer paid twice, refund the later payment in Stripe (Payments &gt; the payment &gt; Refund, reason Duplicate) and do not resend its event.",
    ],
))
story.append(Spacer(1, 4))

story.append(Paragraph("Rules of thumb", h2_style))
story.append(bullets([
    "Every introduction counts against the club's pack whatever the outcome; a fourth is never owed.",
    "Unfinished sign-ups: someone who signed up 3+ days ago and hasn't started a coach, club or mentor profile (or saved one that isn't live yet) gets one reminder email, once. They also see a warning on their profile page. Mentors still waiting for your verification are never nagged.",
    "Founding mentor price: a verified mentor's first mentee introduction is $50 (instead of $100) while the founding coach offer is open. "
    "It is applied automatically at checkout, once per mentor, and ends by itself when the coach founding places run out. "
    "Mentors never use up a founding coach place or get a free credit.",
    "Pay on listings is indicative only and is never an offer or contract (Terms, section 3).",
    "Don't guess a club's region or postcode — leave it blank until you have it from a real source.",
    "If a club's advert gets no introduction in 90 days, its credit is returned automatically; refund requests come through Support.",
]))

doc = SimpleDocTemplate(
    "private/admin/admin-guide.pdf", pagesize=A4,
    leftMargin=22 * mm, rightMargin=22 * mm, topMargin=18 * mm, bottomMargin=18 * mm,
    title="Coach In Mind — Admin Guide",
)
doc.build(story)
print("done")

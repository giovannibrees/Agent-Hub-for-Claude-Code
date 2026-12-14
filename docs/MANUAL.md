# Agent Hub manual

Agent Hub is one screen where all your Claude Code agents report to you. You set the goal, approve
the plan and make the decisions only you can make. A lead agent runs the team, specialists build
and check the work, and test agents use your app as your customers would. This manual explains
every part of it.

![Agent Hub](img/hero.png)

## Contents

1. [What you need](#1-what-you-need)
2. [Set up your hub](#2-set-up-your-hub)
3. [Start a project](#3-start-a-project)
4. [Use it in your other Claude Code projects](#4-use-it-in-your-other-claude-code-projects)
5. [Needs you: making decisions](#5-needs-you-making-decisions)
6. [Your team and the checks](#6-your-team-and-the-checks)
7. [Design, QA and user tests](#7-design-qa-and-user-tests)
8. [Code audit](#8-code-audit)
9. [Running several projects](#9-running-several-projects)
10. [How it works and the rules agents follow](#10-how-it-works-and-the-rules-agents-follow)
11. [Troubleshooting](#11-troubleshooting)

---

## What's new

- **Only the right work resumes:** More info, feedback and Not approved keep a task blocked;
  only an approved card releases it. Parked tasks return to the ready queue by themselves.
- **Release approvals cover exactly what you saw:** Ship it shows the commit and destination,
  needs structured passing results for that commit, and any change to the card (target, colors,
  evidence) needs a new decision. Requirements (acceptance criteria) are traced to tests and
  commits, and the release card lists any without evidence.
- **Pause and resume:** pause an agent or a whole project; the hub shows who reached a safe
  checkpoint, and Resume picks up from there.
- **Overnight coordinator:** every hour it works out which tasks are ready and wakes their free
  owners, wakes checkers for waiting reviews, restarts agents that stopped mid-task and re-delivers
  answers nobody picked up. When only you can unblock the team you get one alert, and each morning
  every hub has an "Overnight on <project>" note. Its rules are a tested script, not a long prompt.
- **Decisions that say what they hold up:** each card shows what waits on it and what continues
  ("Today · T-7 waits · T-5 continues"). When every other path runs out, the card becomes
  **Now · Last blocker** and moves to the top. Busy agents show "Working on T-5 · 1 decision
  pending" instead of "Waiting on you", and the progress card names ready work nobody picked up.
- **Agents keep working while they wait:** they pause only the steps a decision holds up, pick the
  next eligible task themselves, and check for ready work before they rest.
- **Safer answers and releases:** one decision per card version (two devices or an agent's
  four-hour default cannot both decide it), a card that changed after your click is not answered,
  and a half-saved answer is rolled back. **Ship it** appears only on the lead's final release
  card for one commit with every check passed; failed or pending evidence never counts.
- **Two-way messages:** Message an agent as Ask, Instruct or Pause and follow it from Queued to
  Picked up to Replied. A wake that fails shows with a Retry button.
- **Spend that never goes down:** a fresh session keeps the cost of the sessions before it.
- **Rules version check:** the hub warns when its stored rules are older than the page.
- **Lower cost while agents wait:** agents rest instead of checking in every hour, and the hub
  page wakes them when you answer. Several quick answers wake an agent once, not once per answer.
  An hourly coordinator wakes agents with ready work and catches missed wakes.
- **Memory and fresh sessions:** each agent keeps a short memory document in the hub (progress,
  your decisions, what it already told you). After a task or a long session it hands over, and the
  next wake starts a fresh session from that memory instead of reloading a long transcript.
- **Overview page:** every project hub in one place, with one "Needs you" inbox that links to the
  exact card in each hub, stalled agents and spend. The coordinator refreshes it every hour, and each lead updates its row when it posts a card.
- **Proof of work on deliveries:** a checklist on every delivery card (tests ran, every task passed
  its checks, security sweep, something to click through, screenshots) that names what is missing.
- **Only what needs me:** a button that hides everything except the cards waiting for you, handy
  on a phone. Alert links open the hub scrolled to the exact card.
- **Set up this hub:** a short checklist on a new hub until saving, the connector, phone alerts
  and the first project are in place.
- **Urgency:** cards are `now` (phone alert), `today` (daily summary) or `info`. A daily summary
  email across all projects can be set up from `docs/daily-summary-prompt.md`.
- **Task files and shared lessons:** each task has a self-contained file in the repo, and lessons
  from every project are shared through the overview page.
- **Problems view:** every agent shows one state in plain words (working, waiting on you,
  resting until a time, stalled, done), with a summary line above the list and a **Nudge**
  button for stalled agents.
- **Team buttons on each project:** **Planning session** (a round table of product,
  architecture, design and security viewpoints before the plan), **Team review** (several
  viewpoints review the latest delivery, design or preview and give one verdict) and **Sharpen my
  brief** (5 to 8 sharp questions, then a rewritten brief).
- **Right-sized projects:** in Add project, pick Quick fix (straight to build), Feature (a short
  plan) or New product (brief, product spec, architecture, then tasks).
- **Agents rest while they wait for you,** and your answer wakes them, so waiting costs less.
- **One hub per project:** each project gets its own hub page, so cards never mix. **Add project**
  in a hub that already has a project gives you a request to paste into Claude Code, which
  creates the new hub (see `docs/NEW-PROJECT.md`). Messages that read like a new build request
  offer to start a new project instead. Hubs with older shared projects get project tabs.
- **Deletes ask twice:** "Delete them" and "Remove" on profiles need a second click.
- **Build a new app from one form:** pick what you are building (SaaS, web app, landing page,
  internal tool) and the lead starts from a starter checklist, lists the accounts it needs, and
  stops at four checkpoints for you. See [Build a new app](#build-a-new-app).
- **Ship it:** one button on a delivery merges, deploys and checks the live site. See
  [Ship it](#ship-it).
- **Lean team:** one checker runs code review, security and Codex in one pass, and builders merge
  their own checked work, so finished work no longer waits for the lead. See
  [Pick a team](#pick-a-team).
- **Faster wakes and a coordinator:** agents and your answers wake the next agent in about a minute,
  and the hourly coordinator wakes any agent that has ready work or missed a wake. See [Keeping agents awake](#keeping-agents-awake).
- **New look:** a cleaner, easier-to-read design in light and dark.
- **Claude + Codex team:** OpenAI's Codex reviews every task as a second opinion. See
  [Claude leads, Codex reviews](#claude-leads-codex-reviews).
- **Usage limits:** stopped agents show when their limit resets and resume at reset with one
  click. See [Usage limits](#usage-limits).
- **Undo, Snooze, attached files and hidden-character warnings** on cards. See
  [What a card looks like](#what-a-card-looks-like).
- **Search all cards** and **older deliveries and flags folded away**. See [Search](#search) and
  [Deliveries, flags and ideas](#deliveries-flags-and-ideas).

---

## 1. What you need

- A claude.ai account with Claude Code (claude.ai/code). The hub is a private page on claude.ai,
  so there is nothing to install.
- A GitHub repo per project, if you want the agents to start in the cloud with one click.
- The Claude app on your phone, if you want alerts and to answer on the go.

Want to look around first? The [demo hub](https://claude.ai/artifact/9mGDgzk2MaJXm4EzJMg74A) has
sample projects, agents and cards. It is built from `demo/` in this repo (`python3 demo/build.py`).

---

## 2. Set up your hub

Use the setup prompt in the README ("Set it up in 3 steps"): paste it into any Claude chat or
Claude Code session that can create artifacts. It publishes your first hub and the overview page,
stores the rules with their version, creates the alert relay and the hourly coordinator, and can
add the daily summary. Before you trust it, check that your first hub appears on the overview page
and that a coordinator run ends with "nothing to do" for it.

Every project gets its own hub; the overview page lists them all. Bookmark the overview and add it
to your phone's home screen.

The page is private, so only you can open it. To give a colleague access, use the page's Share menu.

---

## 3. Start a project

![The Add project form](img/add-project.png)

1. Open your hub and click **Add project**.
2. Fill in:
   - **Project name**: short, for example `gym-app`.
   - **Team**: Solo, Standard, Product, Secure or Review. See [Pick a team](#pick-a-team).
   - **Priority**: P1, P2 or P3. Cards from P1 projects always come first.
   - **GitHub repo or folder** (optional): where the code lives.
   - **Brief**: what the app is, who it is for, the must-have features, what is out of scope, and the deadline.
3. Click **Create project**.
4. Click **Start in the cloud**. The hub starts every agent as a Claude Code session on claude.ai,
   in auto mode, on the project's GitHub repo. The lead starts first. If you have more than one
   cloud environment, pick one first; the hub remembers it. The first time, claude.ai asks you to
   allow the page to use Claude Code.

### Starting and restarting agents

- Each started agent shows **Open session** in the Agents list, so you can watch it work.
- An agent that stopped shows **Start again**. Use it when the lead flags that an agent is needed.
- A failed start says why on the agent's card, for example that Claude Code is not connected.
  When the message says the session may have started anyway, check claude.ai/code before you
  click again, so you do not run the same agent twice.

### When your organization blocks starting from the page

Some claude.ai organizations do not allow pages to start Claude Code sessions. The first time a
start is refused, the hub remembers it, hides the start buttons and shows **Copy start request**
on each project card that has agents not running. Paste that request into any Claude Code session
you start yourself: it starts every stopped agent of the project, lead first, and records their
sessions in the hub. An organization owner can allow pages to use connectors in the
organization's settings; then the start buttons work again (clear the page's site data to show
them).

Each project card also shows a status line: agents running, tasks in progress and in review,
tasks done, how many cards need you and the last activity.

### Start agents yourself

Under **Or start them yourself** you get one start line per agent, each with a Copy button. Use
them to run agents on your own computer:

1. For each agent, open a new Claude Code session on the project's repo or folder:
   claude.ai/code, the Claude desktop app, or `claude` in a terminal.
2. Switch the session to **auto mode** (Shift+Tab in the terminal, or the mode menu in the app)
   so the agent can write to the hub without asking you each time.
3. Paste the start line. The agent checks in, works, and schedules its own next check, so it keeps going on its own.

### Write a brief the lead can plan from

Click **Help me write the brief** in the Add project form and answer five short questions: what
it is, who uses it, the must-haves, what is out of scope and the deadline. **Write the brief**
turns them into the brief and tells you what is still missing.

The brief is the one thing only you can write. A good one takes five minutes, for example:

```text
A class booking app for my gym, FitClub.
Who: members (many over 60, mostly on phones) and the owner.
Must have: members see the week's classes, book and cancel; owner adds and edits classes;
reminder email the day before.
Out of scope for now: payments, a native app, chat.
Deadline: 4 weeks. Hosting: Cloudflare.
```

The lead reads it, writes the plan with tasks and acceptance criteria, and posts the plan to
**Needs you**. Approve it, or use Feedback to change it. Nothing is built before you approve.

---

## 4. Use it in your other Claude Code projects

There is nothing to install per project. Your one hub page serves every project:

1. Click **Add project** for the new project.
2. Open a Claude Code session in that project and paste the start line the page gives you.

The start line tells the agent where the hub is and to read its rules from the hub itself, so the
project's own files stay untouched. Work you started earlier works the same way: add it as a
project with a brief that describes where things stand, or start with the **Review** team.

---

## 5. Needs you: making decisions

**Needs you** holds every question and approval from every agent. The count shows in the browser
tab. Cards are sorted by project priority (P1 first), then high-priority items, then the ones
waiting longest.

### What a card looks like

Agents write like they would to a busy CEO: a clear title, five bullets at most, and a
recommendation. Questions come batched, numbered, each with its own recommendation.

![A question card](img/card-question.png)

| Button | What happens |
|---|---|
| **Approve** | The agent does what it recommended. On a numbered card, every recommendation is accepted. |
| **Feedback** | Type a one-line answer. Answer per number: `1 yes, 2 no, 3 use option B`. |
| **More info** | The agent posts a follow-up with the missing facts. |
| **Not approved** | The agent drops it and continues other work. |

![Feedback per number](img/card-feedback.png)

- **Undo.** After you click a decision, the card shows "sending in a few seconds" with an
  **Undo** button for 5 seconds. Nothing is saved until then, so a mistaken tap on your phone
  costs nothing.
- **Attach files.** Under Feedback, **Attach files** adds screenshots, sketches, PDFs or notes
  (up to 20 MB each) to your answer. The agent downloads them with your answer.
![Undo after Approve](img/card-undo.png)

![Feedback with an attached file](img/card-attach.png)

![Snoozed cards](img/snoozed.png)

- **Snooze.** Pick 1 hour, 3 hours, tomorrow 9:00 or Monday 9:00 to hide a card until then. It
  comes back by itself; **Snoozed** under the cards lists what is waiting, with **Wake now**.
  Snoozing does not stop a reversible card's 4-hour clock.
- **Hidden characters.** Invisible characters can hide instructions in text, for example in a
  brief or a pasted issue. The page removes them from everything it shows and saves, and a card
  that contained them says so. Read such a card carefully before you approve.

### Phone alerts

When a card needs you, the agent that posted it sends you a push notification and an email
through a Claude routine called **Agent Hub alert**. Choose how often next to the **Needs you**
heading:

| Setting | You get an alert for |
|---|---|
| **Important cards** (default) | High-priority cards and decisions that cannot be undone |
| **Every card** | Every question and approval |
| **Off** | Nothing; check the page yourself |

Status updates, ideas and deliveries never send an alert. The setup prompt creates the routine:
it has no schedule and only runs when an agent fires it, about a minute of Claude time per alert.
Its id is stored in the hub (`config/alert-relay`). Without it, agents skip the alert and the card
is in the hub either way.

### The 4-hour rule

Agents never sit idle waiting for you. While a question is open they keep working on everything
else. A reversible decision shows a clock: if you have not answered within 4 hours, the agent goes
with its own recommendation and posts a status saying so.

Some decisions never time out. Deleting data, payments, publishing anything public, production
data and scope changes always wait for your answer.

### When an agent stopped before reading your answer

Agents stop when their work is delivered, even with a question still open, so you do not pay for
agents that only wait. If an answer is not picked up within 30 minutes and its agent has stopped,
the lead takes it over: it acts on it, hands it to another agent, or tells you which agent to
restart. Answered cards in the feed say "Not picked up yet" until an agent reads them.

---

## 6. Your team and the checks

### Pick a team

| Team | Agents | Use it for |
|---|---|---|
| Lean (default) | lead, builder, checker | Most new apps: one checker runs code review, security and Codex in one pass |
| Solo | lead, builder | Small fixes, landing pages, internal scripts. The lead reviews. |
| Standard | lead, builder, reviewer, security | Most apps, with separate reviewers |
| Claude + Codex | lead, builder, reviewer, codex, security | Most apps, with a second opinion from OpenAI's Codex on every task |
| Product | lead, designer, builder, builder-2, reviewer, qa | Apps with many screens |
| Secure | lead, architect, builder, builder-2, reviewer, security, qa | Payments, personal data, real users, production |
| Review | lead, builder, reviewer, security, cleanup, usertest | An existing app: code audit plus user tests |

You can also type your own list. The name sets the role: names starting with `lead`, `architect`,
`design`, `review`, `security`, `qa`, `usertest`, `cleanup`, `docs`, `codex` or `checker` get that role,
everything else is a builder. Start small and add a role when you miss it: bugs slipping through (add a
reviewer), anything with logins or money (add security), many screens (add a designer and QA).
Seven agents per project is the useful maximum.

### What each role does

| Role | Does | Never does |
|---|---|---|
| Lead | Plans from your brief, assigns tasks, checks every agent about every 30 minutes, merges work, escalates only decisions | Builds features, approves its own plan |
| Architect | Writes the stack, data model and module boundaries before building starts | Writes feature code |
| Designer | Screens, states, color table, accessibility; posts each screen for approval | Writes application logic |
| Builder | One task at a time, test first, own branch; runs tests, build and lint before review | Adds features or packages the task does not ask for |
| Reviewer | Reads the real diff and runs the tests itself; pass or fail with findings | Edits product code, passes untested work |
| Security | 10-point checklist on every sensitive task, plus a full sweep before delivery | Attacks live systems |
| QA | End-to-end tests of every user-facing task in a real browser, with screenshots | Weakens a test to make it pass |
| Usertest | Uses the app as your customer profiles | Fixes code, invents goals |
| Cleanup | Finds dead code, duplicates and unused packages, with proof | Restyles working code for taste |
| Docs | Keeps the README and setup true by running every command | Changes application code |
| Codex | Runs OpenAI's Codex on every task's change, checks each finding against the code, passes or fails the task | Edits code, gives Codex write access |

The full cards are in [ROLES.md](../ROLES.md).

### How the lead splits the work

- **One task, one goal.** A task delivers something a user can see or use, end to end.
- **Small enough for one session**, with acceptance criteria written as "Given ... when ... then ...".
- **No two builders on the same files at the same time.** Overlapping tasks run one after the other.
- **Design before build.** Screens are approved before their build task starts.

### The checks

```mermaid
flowchart LR
    A[Builder<br/>tests, build, lint] --> B[Reviewer<br/>code]
    A --> C[Security<br/>when needed]
    B & C -->|pass| D[QA<br/>real browser]
    D -->|pass| E[Lead: done]
    B & C & D -.->|fail + findings| A
```

| Check | Who | Required when |
|---|---|---|
| code | reviewer (the lead in a Solo team) | always |
| security | security | login, accounts, permissions, user input, uploads, payments, personal data, secrets, database queries, external APIs, new packages |
| qa | qa (the designer for pure visual work) | anything a user sees or clicks |

Every reviewer uses the same scale. Critical and high block the task, medium is fixed if cheap,
low never blocks. Each finding names the file, the line, what triggers it and what goes wrong.
After 5 failed rounds on one task, the lead asks you what to do.

---

## 7. Design, QA and user tests

Three agents look at your app from the outside: the designer decides how it should look, QA proves
it works, and the usertest agent finds out whether real people can use it.

### Design approvals

The designer writes `docs/DESIGN.md` (screens, layout, empty, loading and error states, colors, type
sizes, contrast and focus) and posts every screen to **Needs you** before it is built. The card
shows the screenshot and a color table with name, hex and where each color is used.

![A design approval card with a screenshot and color table](img/card-design.png)

Approve it, or reply with Feedback such as "darker navy, signal color only on the pay button". The
builder starts the screen only after your approval, so you never pay for building the wrong design.

### QA

When a user-facing task passes code review, QA writes and runs browser tests for every acceptance
criterion, including the error cases: wrong input, not logged in, page not found. It attaches a
screenshot of each tested screen. A flaky test is fixed or reported, never skipped. The designer
also compares built screens to the approved design and sends differences back.

### Customer profiles

On a project card, open **Customer profiles** and add the people who will use your app.

![Project card with customer profiles](img/project-card.png)

| Field | Example |
|---|---|
| Name | Maria |
| Age | 68 |
| IT skill | none, basic, average, advanced or expert |
| Device | phone, tablet or desktop |
| Goals | Book a yoga class for Tuesday, cancel it again |
| Needs | Poor eyesight, impatient, Spanish speaker |

Three profiles cover most apps: a beginner on a phone, an expert in a hurry on a desktop, and
someone who reads the app in a second language.

### Running a user test

Click **Run user test** next to a profile, or **Test with all profiles**. The job goes to the
project's usertest agent, or to the lead if the team has none. The agent opens the app in a real
browser and turns the profile into test settings:

| If the profile says | The agent tests like this |
|---|---|
| IT skill none or basic | Reads every screen fully, does not recognize icons without a label, never uses shortcuts or the back button on purpose, gives up after 2 failed tries and records where |
| IT skill average | Normal use, tries the obvious button first |
| IT skill advanced or expert | Fast: shortcuts, back button, refresh halfway through, two tabs, odd input |
| Age 65+ or poor eyesight | 200% browser zoom, checks contrast, text size and tap targets of at least 44px |
| Phone | 390 by 844 screen, touch, slow connection |
| Tablet / desktop | 820 by 1180 / 1440 by 900 |
| Impatient | Leaves any step that takes over 5 seconds or 3 screens |
| Another language | Notes every word that is jargon or unclear |

It follows the profile's goals plus the app's main journeys and thinks aloud: at each step it
writes down what the person expects and what happens.

### What you get back

A short card in your feed, five bullets at most, with screenshots:

![User test card for Maria with a screenshot of the time picker](img/card-usertest.png)

And a full report in the repo, `docs/user-tests/<date>-<profile>.md`. An example:

```markdown
# User test: Maria (68, basic IT skill, phone, poor eyesight) on booking a class

Settings: 390x844 phone, 200% zoom, slow connection.

| Step | Maria expects | What happened |
|---|---|---|
| Open the app | Today's classes | Week view; Tuesday found after scrolling |
| Tap "Yoga for beginners" | Book button | Book button large and clear |
| Pick a time | Tap 09:30 | Missed twice, buttons are 20px high; got it on the 3rd try |
| See status | "Spots free" | Yellow "Waitlist" badge although 6 spots are free |

Findings
- bug: time buttons 20px high at 200% zoom, need at least 44px (screenshot 2)
- confusing: "Waitlist" badge shown on classes with free spots (screenshot 3)
- idea: "Add to calendar" after booking
```

| Label | Meaning | What happens next |
|---|---|---|
| bug | Broken or wrong | The lead creates a fix task |
| blocker | The person cannot finish the goal | Fix task with high priority |
| confusing | It works, but the person got lost | Fix task or idea, the lead decides |
| idea | An improvement | Ideas backlog, never built without you |

After the fix, the agent runs the same profile again and confirms the problem is gone. That re-test
matters: when Agent Hub tested itself, the re-test found a new bug that the first fix had caused.

<p>
  <img src="img/maria-before.png" alt="Before the fix at 200% zoom" width="240">
  <img src="img/maria-after.png" alt="After the fix at 200% zoom" width="240">
</p>

The agent never uses real personal data or real payments, and never changes code.

---

## 8. Code audit

**Run code audit** on a project card asks for a review of the whole codebase by three reviewers who
work separately:

| Reviewer | Looks for |
|---|---|
| Security | Injection, missing access checks, secrets in code or history, unsafe uploads, risky packages |
| Cleanup | Dead code, duplicated logic, unused packages, leftover debug output, abstractions with one user |
| Code reviewer | Bugs, missing error handling, slow queries, work repeated in loops, oversized pages |

```mermaid
flowchart LR
    A[Run code audit] --> S[Security]
    A --> C[Cleanup]
    A --> R[Reviewer]
    S & C & R --> L[Lead checks every finding<br/>drops duplicates]
    L --> Card[One approval card]
    Card -->|Approve| F[Fix tasks with checks]
    L -.->|smaller findings| I[Ideas backlog]
```

You get one card with the fixes worth making. Smaller findings are parked as ideas.

![Code audit card](img/card-audit.png)

Nothing changes until you approve. The exception is a critical security hole, which is fixed at
once and reported. A real secret found in the code arrives as a separate high-priority card,
because deleting it from the code does not make it safe again: the key has to be replaced.

---

## 9. Running several projects

### Progress

The top of the page shows one card per active project: every step in plain words, from the
approved plan through each task to the delivery. A green tick is done, an orange dot is happening
now with what the agent is doing ("writing tests for URL cleanup"), an open circle is still to
come, and an exclamation mark needs you. The bottom line counts the agents working, asleep or
stopped on a usage limit, and the cards that need you.

### Last 24 hours

The top of the page shows one line per project, most important first: tasks done, deliveries,
work sent back by checks, stalled tasks, lead flags and how many items need you. It is worked out
from the hub's own data, so it costs nothing.

![Last 24 hours](img/digest.png)

### Claude leads, Codex reviews

Pick the **Claude + Codex** team, or add an agent called `codex` to any team. Claude stays the
lead and the builder. Every task then also needs the `codex` check: the codex agent runs OpenAI's
Codex review on the builder's change, checks each finding against the real code, and passes the
task or sends it back with the confirmed findings. The builder fixes them and the task goes
through the checks again, Codex included.

Codex needs OpenAI access in the environment where the agents run: an `OPENAI_API_KEY` secret in
the cloud environment's settings. Codex usage is billed by OpenAI, separately from Claude. If
Codex cannot run, the codex agent tells the lead and never reviews in Codex's name.

### Usage limits

![Usage limit banner](img/limit-banner.png)

When an agent stops on its Claude usage limit, its card in the Agents list says so and when the
limit resets, and a banner above **Needs you** lists every stopped agent. **Resume at reset**
(one agent) or **Resume all at reset** schedules a message to each stopped agent two minutes
after its reset, so it carries on by itself. This works for agents the hub started.

### Cost and budget

Each project card shows what its agents have cost so far, read from the Claude Code sessions the
hub started, and refreshed every 10 minutes while the page is open and at every lead check.

- **Budget in $**: type an amount and press Enter. Leave it empty for no limit.
- **At 80%** the lead sends you a high-priority card: raise the budget or cut scope.
- **At 100%** the lead tells every agent to finish its current step, push its work and stop, and
  asks you whether to raise the budget. Raise it on the project card, then use **Start again**
  on the agents the lead names.
- Agents you started yourself from a start line are not counted, because the hub does not know
  their sessions.

### Priorities

Set P1, P2 or P3 on each project card. Needs you shows P1 cards first. Leads of lower-priority
projects keep working; you just see their questions later.

### Message all leads

**Message all leads** sends one instruction to the lead of every project, for example "pause all
deploys until Monday". Each lead picks it up on its next check (within about 30 minutes) and
passes it on to its own agents where it applies.

![Message all leads](img/broadcast.png)

### Build a new app

In **Add project**, choose **What are you building?** and, if it already runs somewhere, the
**Live URL**.

- **SaaS, web app, landing page or internal tool:** the lead plans from a starter checklist for
  that kind of app (for a SaaS: landing page with pricing, signup and login, the core feature,
  test-mode billing, settings, email, privacy and terms, error tracking, deploys with a preview
  link). Anything the brief rules out goes on the never-list on purpose.
- **Accounts:** before building, the lead lists what it needs (GitHub repo, hosting, database,
  payments, email, API keys) and asks once, saying where to add each one. Keys go into your cloud
  environment's secrets, never into the hub.
- **Four checkpoints for you**, shown in Progress: the plan, the design, the first preview link
  to click through, and the delivery with Ship it. Nothing goes live and no money moves without
  you.
- **Live URL:** the lead first checks what really serves that address and writes down how a
  change gets there. If the project's code cannot reach it, you hear it in the plan card, not at
  the end.

### Ship it

A delivery for a project with a pull request or a live URL has a **Ship it** button (with Undo).
The lead merges, deploys, then loads the live URL and confirms the change is really there. Only
then does Progress show **Live on <your site>**. If the change does not show up within 15
minutes, you get a high-priority card with the cause. Ship it approves that release, including the
first one to real users; deleting data and turning on real payments still get their own card.

### Releases

Each project card has **Deploy previews automatically (production only on Ship it)**, on by
default: after each finished epic the lead deploys the project to a preview link you can click
through. Production, meaning your live URL or anything real users see, only changes when you
press **Ship it** on the delivery. Deleting or reshaping existing data and turning on real
payments always get their own approval card as well. Turn the switch off and previews are only
made when you ask.

### Lessons

After each project the lead saves up to 5 one-line lessons, for example "Ask about the payment
provider before planning checkout". It reads them when it plans the next project.

### GitHub status

Tasks and cards show their pull request, its CI result and a preview link when the agents work
in GitHub: **PR #14 · CI passed · Preview**. The builder records it when the task goes to review,
and the lead refreshes the CI result at every check. A task with failing CI cannot be marked done.

### Search

![Search all cards](img/search.png)

**Search all cards** above the Feed finds cards by any words in their title, bullets,
recommendation, answer, agent or project, across open cards and the latest 300.

### Deliveries, flags and ideas

Deliveries and lead flags older than 3 days fold into **Older than 3 days**. A delivery whose pull
request is merged is filed by the lead automatically.

- **Deliveries**: finished work with links and proof it was tested. **Acknowledge** files it away.

  ![A delivery card](img/card-delivery.png)

- **Lead agent flags**: problems the lead thinks you should see, such as a builder stalled for two hours.
- **Ideas backlog**: new ideas from agents and test users. **Keep for later** or **Drop**. Nothing
  here is built until you start a project for it.

### The rest of the page

- **Agents**: a green dot means active in the last 30 minutes, gray means idle. Each shows its
  project, role, current task and "Waiting on you". Click a name to see only its items.
  **Message** sends one agent an instruction.

  ![The agents rail](img/agents.png)

- **Projects**: phase, progress, plan scope, never-list, every task with its owner and status, and
  the customer profiles.
- **Feed**: everything else, newest first, including your past answers. Filter by agent, project and type.
- **Delete old items**: a link at the bottom when closed items are older than 30 days.

### On your phone

The page works in the Claude app and any phone browser, in light and dark, and stays readable at
200% zoom.

<p>
  <img src="img/phone.png" alt="Agent Hub on a phone" width="260">
  <img src="img/phone-dark-needs.png" alt="Needs you in dark mode on a phone" width="260">
</p>

---

## 10. How it works and the rules agents follow

```mermaid
sequenceDiagram
    participant You
    participant Hub as Agent Hub page
    participant Lead
    participant Agent as Builder / reviewer / ...
    You->>Hub: Add project + brief
    Lead->>Hub: Plan (approval card)
    You->>Hub: Approve
    Lead->>Hub: Tasks
    Agent->>Hub: Status, questions, evidence
    You->>Hub: Answers
    Agent->>Hub: Reads answers on its next loop
    Lead->>Hub: Checks agents every ~30 min
    Lead->>Hub: Delivery
```

Behind the page is a small database that belongs to the artifact. Agents write their items to it
and read your answers from it with Claude Code's artifact tools. The rules and role cards are stored
in the same database, so every agent always reads the current version and your projects stay untouched.

The full rules are in [cloud/PROTOCOL.md](../cloud/PROTOCOL.md). In short:

- The hub is the only channel. Agents do not ask you in their own chat.
- Report like to a CEO: bullets and key facts only, five per item at most.
- Batch questions into one card with numbered points, each with a recommendation. Ask only when
  blocked, and keep working on everything else meanwhile.
- Screenshots for anything visual, color tables for anything about colors.
- Only planned tasks. New ideas go to the ideas backlog.
- A status at least every 2 hours. Deliver with proof, then stop. No invented work.
- The 4-hour rule applies only to reversible decisions.

### Keeping agents awake

When an agent hands work to another, and when you answer a card or send a message, the next agent
gets a one-off wake-up in its own session about a minute later, instead of waiting for its timed
check. Several quick answers wake an agent once. An agent that handed over starts a fresh session
from its memory instead. The **Agent Hub coordinator** scheduled task runs every hour: it wakes the owner of every ready
task that is free, wakes checkers for waiting reviews, restarts agents that stopped mid-task,
delivers answers nobody picked up, alerts you once when a card of yours is the last blocker, and
writes an "Overnight on <project>" note each morning. Set it up once by asking Claude Code:
"Create the Agent Hub coordinator scheduled task from docs/watchdog-prompt.md".

### Keeping cost down

- Agents stop when their work is delivered instead of looping while they wait.
- Reviewers wake only when something is in review, and stop when the project is delivered.
- Put the lead and architect on the strongest model, builders and checkers on a mid-tier model,
  docs on the cheapest (`/model` when you start the session).
- Security runs on the tasks that need it plus one final sweep, not on every change.

---

## 11. Troubleshooting

| Problem | Fix |
|---|---|
| An agent keeps asking permission to write to the hub | Switch its session to auto mode, or approve once and allow ArtifactData for the session. |
| An agent shows Idle | It has not checked in for 30 minutes. Click **Start again** on its card, or open its session and send any message to wake it. |
| Answers do not save | The page shows "Not saved" on the card and an **Allow saving** banner. Click it and allow the page's database, then answer again. |
| No **Start in the cloud** button | The page was published without the Claude Code connector, or you turned it off in the page's Permissions menu. Paste the start lines instead. |
| "Your organization does not allow starting sessions from a page" | Use **Copy start request** on the project card and paste it into a Claude Code session you start yourself. |
| Your answer did not reach the agent | The page wakes the agent within about a minute. If that wake fails, the agent's row says "Couldn't wake" with a **Retry** button, and the page retries twice by itself. If the page was closed before the wake went out, the hourly coordinator delivers it: the longest an answer waits is about an hour. |
| An agent asked you in its own chat | Tell it: "Use the hub for questions." The protocol says the hub is the only channel. |
| A UI card has no screenshot | The card shows a warning. Click **More info** and ask for the screenshot. |
| The page says it needs its database | Open the link on claude.ai while signed in. |
| "The hub database is full" | Use the delete link at the bottom of the page. The hub holds 25,000 records. |
| A colleague cannot open the link | Share it from the page's Share menu. |

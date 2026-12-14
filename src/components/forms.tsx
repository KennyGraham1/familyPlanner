"use client";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  CheckSquare,
  ShoppingBasket,
  StickyNote,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  colors,
  dateKey,
  daysBetween,
  formatDate,
  formatTime,
  isMultiDay,
  occurrenceLabel,
  shiftDate,
  uid,
  eventSchema,
  taskSchema,
  shoppingSchema,
  noteSchema,
  memberSchema,
  ownedBy,
  repeatLabels,
  repeats,
  choreRepeatLabels,
  choreRepeats,
  removeMemberChanges,
  type FamilyEvent,
  type Task,
  type ShoppingItem,
  type Note,
  type Member,
} from "@/lib/data";
import { eventConflicts } from "@/lib/event-conflicts";
import { lineItems } from "@/lib/planning";
import { guessAisle } from "@/lib/shopping";
import { usePlanner } from "./planner-provider";
import { Avatar, Field, FormActions, Modal } from "./ui";
import { PlaceInput } from "./place-input";
import { EventCollaboration } from "./event-tools";

export type Editor =
  | {
      kind: "event";
      item?: FamilyEvent;
      date?: string;
      day?: string;
      rescheduleFrom?: { eventId: string; day: string };
    }
  | { kind: "task"; item?: Task; memberId?: string; date?: string }
  | { kind: "shopping"; item?: ShoppingItem }
  | { kind: "note"; item?: Note }
  | { kind: "member"; item?: Member }
  | { kind: "quick"; date?: string };
export function EditorModal({
  editor,
  onClose,
  open,
}: {
  editor: Editor;
  onClose: () => void;
  open: (editor: Editor) => void;
}) {
  const { data, apply, applyWithUndo, notify, currentMemberId, access } =
    usePlanner();
  // Profiles linked to someone's account can't be removed (the database refuses).
  const linkedAccount =
    editor.kind === "member" && editor.item
      ? access.find((a) => a.member_id === editor.item!.id)
      : undefined;
  const [saving, setSaving] = useState(false);
  const [draftId] = useState(uid);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState(false);
  const event = editor.kind === "event" ? editor.item : undefined;
  const [allDay, setAllDay] = useState(Boolean(event?.allDay));
  const [multiDay, setMultiDay] = useState(
    Boolean(event?.endDate && event.endDate !== event.date),
  );
  // Start and end dates move together, so the end can't fall behind the start.
  const [startDate, setStartDate] = useState(
    event?.date ??
      (editor.kind === "event" ? editor.date : undefined) ??
      dateKey(new Date()),
  );
  const [endDate, setEndDate] = useState(
    event?.endDate ?? event?.date ?? startDate,
  );
  function changeStart(next: string) {
    if (!next) return setStartDate(next);
    // Keep the event's length when its start moves.
    const length =
      startDate && endDate >= startDate ? daysBetween(startDate, endDate) : 0;
    setStartDate(next);
    setEndDate(shiftDate(next, length));
  }
  function changeMultiDay(on: boolean) {
    setMultiDay(on);
    if (on && endDate <= startDate) setEndDate(shiftDate(startDate, 1));
  }
  const [location, setLocation] = useState(event?.location ?? "");
  const [place, setPlace] = useState(event?.place);
  // Bias place search toward the family's most recently used place.
  const near = data.events.findLast((e) => e.place)?.place;
  const chore = editor.kind === "task" ? editor.item : undefined;
  const [choreRepeat, setChoreRepeat] = useState<(typeof choreRepeats)[number]>(
    chore?.repeat ?? "none",
  );
  // Who takes turns, in the order they were picked.
  const [turns, setTurns] = useState<string[]>(chore?.rotation ?? []);
  const [repeat, setRepeat] = useState<(typeof repeats)[number]>(
    event?.repeat ?? "none",
  );
  const [startTime, setStartTime] = useState(
    event && !event.allDay ? event.start : "09:00",
  );
  const [endTime, setEndTime] = useState(
    event && !event.allDay ? event.end : "10:00",
  );
  const [repeatUntil, setRepeatUntil] = useState(event?.until ?? "");
  const [dropOff, setDropOff] = useState(event?.dropOffMemberId ?? "");
  const [pickup, setPickup] = useState(event?.pickupMemberId ?? "");
  const [selected, setSelected] = useState<string[]>(
    editor.kind === "event" && editor.item
      ? editor.item.memberIds
      : [currentMemberId],
  );
  const conflicts = useMemo(() => {
    if (editor.kind !== "event") return [];
    // Validate the schedule before checking it, even while the title is empty.
    const draft = eventSchema.safeParse({
      id: event?.id ?? draftId,
      title: "New event",
      date: startDate,
      start: allDay ? "00:00" : startTime,
      end: allDay ? "23:59" : endTime,
      memberIds: selected,
      repeat,
      location: "",
      notes: "",
      category: "Activity",
      ...(dropOff ? { dropOffMemberId: dropOff } : {}),
      ...(pickup ? { pickupMemberId: pickup } : {}),
      ...(event?.excludedDates ? { excludedDates: event.excludedDates } : {}),
      ...(event?.excludedRanges
        ? { excludedRanges: event.excludedRanges }
        : {}),
      ...(multiDay ? { endDate } : {}),
      ...(repeat !== "none" && repeatUntil ? { until: repeatUntil } : {}),
      ...(allDay ? { allDay: true } : {}),
    });
    return draft.success ? eventConflicts(draft.data, data.events) : [];
  }, [
    editor.kind,
    event,
    draftId,
    startDate,
    startTime,
    endTime,
    selected,
    repeat,
    multiDay,
    endDate,
    repeatUntil,
    allDay,
    data.events,
    dropOff,
    pickup,
  ]);
  const [color, setColor] = useState(
    editor.kind === "member"
      ? (editor.item?.color ?? "lavender")
      : editor.kind === "note"
        ? (editor.item?.color ?? "yellow")
        : "lavender",
  );
  const item = editor.kind === "quick" ? undefined : editor.item;
  const titles = {
    event: "event",
    task: "chore",
    shopping: "shopping item",
    note: "family note",
    member: "family member",
    quick: "something new",
  };
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setSaving(true);
    const f = new FormData(e.currentTarget),
      get = (key: string) => String(f.get(key) ?? "").trim();
    const id = item?.id ?? draftId;
    let success = false;
    let savedEvent: FamilyEvent | undefined;
    try {
      if (editor.kind === "event") {
        const date = get("date"),
          lastDate = multiDay ? get("endDate") : "",
          until = repeat !== "none" ? get("until") : "";
        const previous = data.events.find((e) => e.id === id);
        const checklist = lineItems(
          get("checklist"),
          (previous ?? event)?.checklist,
        );
        const excludedDates = get("excludedDates")
          .split(/[\s,]+/)
          .filter(Boolean);
        const holidayStart = get("holidayStart"),
          holidayEnd = get("holidayEnd");
        // The form edits the first holiday in place; any others stay as they are.
        // Clearing both dates removes it. Events that don't repeat skip nothing.
        const excludedRanges =
          repeat === "none"
            ? []
            : [
                ...(holidayStart && holidayEnd
                  ? [{ start: holidayStart, end: holidayEnd }]
                  : []),
                ...(previous?.excludedRanges?.slice(1) ?? []),
              ];
        const value = eventSchema.parse({
          id,
          ...(previous?.origin ? { origin: previous.origin } : {}),
          ...(dropOff ? { dropOffMemberId: dropOff } : {}),
          ...(pickup ? { pickupMemberId: pickup } : {}),
          ...(checklist.length ? { checklist } : {}),
          ...(previous?.checklistDone
            ? {
                checklistDone: Object.fromEntries(
                  Object.entries(previous.checklistDone).map(([day, ids]) => [
                    day,
                    ids.filter((id) => checklist.some((s) => s.id === id)),
                  ]),
                ),
              }
            : {}),
          ...(excludedDates.length ? { excludedDates } : {}),
          ...(excludedRanges.length ? { excludedRanges } : {}),
          title: get("title"),
          date,
          // All-day events keep placeholder times so older data stays compatible.
          start: allDay ? "00:00" : get("start"),
          end: allDay ? "23:59" : get("end"),
          memberIds: selected,
          location: get("location"),
          notes: get("notes"),
          repeat,
          category: get("category"),
          ...(lastDate && lastDate !== date ? { endDate: lastDate } : {}),
          ...(until ? { until } : {}),
          ...(allDay ? { allDay: true } : {}),
          ...(place ? { place } : {}),
        });
        const source = editor.rescheduleFrom
          ? data.events.find((e) => e.id === editor.rescheduleFrom?.eventId)
          : undefined;
        if (editor.rescheduleFrom && !source)
          throw new Error("The repeating event no longer exists.");
        if (source && editor.rescheduleFrom) {
          value.origin = editor.rescheduleFrom;
          const done = source.checklistDone?.[editor.rescheduleFrom.day];
          if (done)
            value.checklistDone = {
              [value.date]: done.filter((id) =>
                value.checklist?.some((s) => s.id === id),
              ),
            };
        }
        success = await apply([
          ...(source
            ? [
                {
                  collection: "events" as const,
                  action: "upsert" as const,
                  value: {
                    ...source,
                    excludedDates: [
                      ...new Set([
                        ...(source.excludedDates ?? []),
                        editor.rescheduleFrom!.day,
                      ]),
                    ],
                  },
                },
              ]
            : []),
          { collection: "events", action: "upsert", value },
        ]);
        if (success) savedEvent = value;
      } else if (editor.kind === "task") {
        const repeating = choreRepeat !== "none";
        const value = taskSchema.parse({
          id,
          title: get("title"),
          memberId: get("memberId"),
          due: get("due"),
          done: editor.item?.done ?? false,
          priority: get("priority"),
          ...(editor.item?.doneAt ? { doneAt: editor.item.doneAt } : {}),
          ...(repeating
            ? {
                repeat: choreRepeat,
                series: editor.item?.series ?? id,
                ...(turns.length >= 2 ? { rotation: turns } : {}),
              }
            : {}),
        });
        success = await apply({ collection: "tasks", action: "upsert", value });
      } else if (editor.kind === "shopping") {
        const value = shoppingSchema.parse({
          id,
          name: get("name"),
          quantity: get("quantity"),
          category:
            editor.item?.category ??
            guessAisle(get("name"), data.shopping) ??
            "Other",
          done: editor.item?.done ?? false,
        });
        success = await apply({
          collection: "shopping",
          action: "upsert",
          value,
        });
      } else if (editor.kind === "note") {
        const value = noteSchema.parse({
          id,
          title: get("title"),
          body: get("body"),
          memberId: get("memberId"),
          color,
          pinned: f.get("pinned") === "on",
          createdAt: editor.item?.createdAt ?? new Date().toISOString(),
        });
        success = await apply({ collection: "notes", action: "upsert", value });
      } else if (editor.kind === "member") {
        const value = memberSchema.parse({
          id,
          name: get("name"),
          role: get("role"),
          emoji: get("emoji") || "🌻",
          color,
        });
        success = await apply({
          collection: "members",
          action: "upsert",
          value,
        });
      }
      if (success) {
        const overlappingEvent = savedEvent;
        if (overlappingEvent && conflicts.length > 0) {
          notify(
            `Event saved. Overlaps with ${conflicts[0].event.title}${conflicts.length > 1 ? ` and ${conflicts.length - 1} more ${conflicts.length === 2 ? "plan" : "plans"}` : ""}.`,
            false,
            {
              label: "Review",
              run: () => open({ kind: "event", item: overlappingEvent }),
            },
          );
        } else
          notify(
            item
              ? "Changes saved."
              : `${titles[editor.kind].charAt(0).toUpperCase() + titles[editor.kind].slice(1)} added.`,
          );
        onClose();
      }
    } catch (e) {
      const issue = (e as { issues?: { message: string }[] }).issues?.[0]
        ?.message;
      setError(issue ?? "Please check the form and try again.");
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    if (!item || editor.kind === "member" || editor.kind === "quick") return;
    const collection = {
      event: "events",
      task: "tasks",
      shopping: "shopping",
      note: "notes",
    } as const;
    setSaving(true);
    const label = titles[editor.kind];
    const ok = await applyWithUndo(
      { collection: collection[editor.kind], action: "remove", id: item.id },
      `${label.charAt(0).toUpperCase() + label.slice(1)} deleted.`,
    );
    setSaving(false);
    if (ok) onClose();
  }
  const memberOptions = data.members.map((m) => (
    <option key={m.id} value={m.id}>
      {m.name}
    </option>
  ));
  const colorPicker = (
    <div className="field">
      <span>Pick a colour</span>
      <div className="color-picker">
        {colors.map((c) => (
          <button
            type="button"
            key={c}
            aria-label={c === "lavender" ? "Forest green" : c}
            title={c === "lavender" ? "Forest green" : c}
            aria-pressed={color === c}
            className={`color-option ${c} ${color === c ? "selected" : ""}`}
            onClick={() => setColor(c)}
          />
        ))}
      </div>
    </div>
  );
  return (
    <Modal
      title={
        editor.kind === "quick"
          ? "Add something"
          : `${item ? "Edit" : "Add"} ${titles[editor.kind]}`
      }
      subtitle={
        event && event.repeat !== "none"
          ? "Changes apply to every repeat of this event."
          : editor.kind === "quick" &&
              editor.date &&
              editor.date !== dateKey(new Date())
            ? `Adding plans for ${formatDate(editor.date, { dateStyle: "full" })}`
            : undefined
      }
      onClose={onClose}
    >
      {editor.kind === "quick" ? (
        <div className="quick-options">
          {(
            [
              [
                "event",
                CalendarDays,
                "An event",
                "Something to look forward to",
              ],
              ["task", CheckSquare, "A chore", "A job around the house"],
              [
                "shopping",
                ShoppingBasket,
                "A shopping item",
                "Something we need",
              ],
              ["note", StickyNote, "A family note", "Something to share"],
              ["member", Users, "A family member", "Make room for your people"],
            ] as [
              Exclude<Editor["kind"], "quick">,
              LucideIcon,
              string,
              string,
            ][]
          ).map(([kind, Icon, title, description]) => (
            <button
              key={kind}
              onClick={() =>
                open(
                  kind === "task" || kind === "event"
                    ? { kind, date: editor.date }
                    : { kind },
                )
              }
            >
              <span
                className={`quick-icon ${kind === "event" ? "lavender" : kind === "task" ? "sage" : kind === "shopping" ? "peach" : "yellow"}`}
              >
                <Icon size={22} />
              </span>
              <span>
                <strong>{title}</strong>
                <small>{description}</small>
              </span>
              <span className="quick-plus">+</span>
            </button>
          ))}
        </div>
      ) : removing && editor.kind === "member" && editor.item ? (
        <RemoveMember
          member={editor.item}
          onCancel={() => setRemoving(false)}
          onDone={onClose}
        />
      ) : (
        <form onSubmit={submit}>
          {editor.kind === "event" && (
            <>
              <Field label="What's happening?">
                <input
                  name="title"
                  placeholder="e.g. Football practice"
                  defaultValue={editor.item?.title}
                  required
                  maxLength={150}
                  autoFocus
                />
              </Field>
              <div className="inline-checks">
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={allDay}
                    onChange={(e) => setAllDay(e.target.checked)}
                  />{" "}
                  All day
                </label>
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={multiDay}
                    onChange={(e) => changeMultiDay(e.target.checked)}
                  />{" "}
                  Several days
                </label>
              </div>
              <div className={multiDay ? "form-grid" : undefined}>
                <Field label="Date">
                  <input
                    name="date"
                    type="date"
                    value={startDate}
                    onChange={(e) => changeStart(e.target.value)}
                    required
                  />
                </Field>
                {multiDay && (
                  <Field label="End date">
                    <input
                      name="endDate"
                      type="date"
                      value={endDate}
                      min={startDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      required
                    />
                  </Field>
                )}
              </div>
              {!allDay && (
                <div className="form-grid">
                  <Field label="Starts at">
                    <input
                      name="start"
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="Ends at">
                    <input
                      name="end"
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      required
                    />
                  </Field>
                </div>
              )}
              <div className="field">
                <span>Who’s coming?</span>
                <div className="member-picker">
                  {data.members.map((m) => (
                    <button
                      type="button"
                      className={`member-chip ${selected.includes(m.id) ? "selected" : ""}`}
                      key={m.id}
                      aria-label={m.name}
                      aria-pressed={selected.includes(m.id)}
                      onClick={() =>
                        setSelected(
                          selected.includes(m.id)
                            ? selected.filter((id) => id !== m.id)
                            : [...selected, m.id],
                        )
                      }
                    >
                      <Avatar member={m} small />
                      {m.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-grid">
                {(["Drop-off adult", "Pickup adult"] as const).map(
                  (label, i) => (
                    <Field key={label} label={label}>
                      <select
                        value={i ? pickup : dropOff}
                        onChange={(e) =>
                          (i ? setPickup : setDropOff)(e.target.value)
                        }
                      >
                        <option value="">Unassigned</option>
                        {data.members.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ),
                )}
              </div>
              <Field
                label="Bring-along checklist"
                hint="One item per line. Ticks reset for each occurrence."
              >
                <textarea
                  name="checklist"
                  rows={3}
                  defaultValue={event?.checklist
                    ?.map((s) => s.title)
                    .join("\n")}
                  maxLength={6000}
                />
              </Field>
              <Field label="Where?">
                <PlaceInput
                  value={location}
                  place={place}
                  near={near}
                  onChange={(text, picked) => {
                    setLocation(text);
                    // Typing changes the place, so its old map position no longer applies.
                    setPlace(picked);
                  }}
                />
              </Field>
              <div className="form-grid">
                <Field label="Category">
                  <select
                    name="category"
                    defaultValue={editor.item?.category ?? "Activity"}
                  >
                    {[
                      "Activity",
                      "School",
                      "Appointment",
                      "Family time",
                      "Work",
                    ].map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Repeat">
                  <select
                    name="repeat"
                    value={repeat}
                    onChange={(e) =>
                      setRepeat(e.target.value as (typeof repeats)[number])
                    }
                  >
                    {repeats.map((r) => (
                      <option key={r} value={r}>
                        {repeatLabels[r]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              {repeat !== "none" && (
                <Field
                  label="Repeat until"
                  hint="Optional. Leave empty to keep repeating."
                >
                  <input
                    name="until"
                    type="date"
                    value={repeatUntil}
                    onChange={(e) => setRepeatUntil(e.target.value)}
                  />
                </Field>
              )}
              {repeat !== "none" && (
                <details className="schedule-exceptions">
                  <summary>School terms and skipped dates</summary>
                  <Field
                    label="Skip dates"
                    hint="YYYY-MM-DD, separated by commas. Move one occurrence from preparation below."
                  >
                    <textarea
                      name="excludedDates"
                      defaultValue={event?.excludedDates?.join(", ")}
                      rows={2}
                    />
                  </Field>
                  <div className="form-grid">
                    <Field label="Holiday starts">
                      <input
                        name="holidayStart"
                        type="date"
                        defaultValue={event?.excludedRanges?.[0]?.start}
                      />
                    </Field>
                    <Field label="Holiday ends">
                      <input
                        name="holidayEnd"
                        type="date"
                        defaultValue={event?.excludedRanges?.[0]?.end}
                      />
                    </Field>
                  </div>
                </details>
              )}
              <div role="status" aria-live="polite" aria-atomic="true">
                {conflicts.length > 0 && (
                  <div className="event-conflicts">
                    <strong className="event-conflicts-heading">
                      <AlertTriangle size={17} aria-hidden="true" />
                      Scheduling overlap
                    </strong>
                    <p>
                      These plans include the same family members. You can still
                      save this event.
                    </p>
                    <ul>
                      {conflicts
                        .slice(0, 3)
                        .map(({ event: other, day, memberIds }) => (
                          <li key={other.id}>
                            <strong>{other.title}</strong>
                            <span>
                              {data.members
                                .filter((m) => memberIds.includes(m.id))
                                .map((m) => m.name)
                                .join(", ")}
                              {" · "}
                              {formatDate(day, {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })}
                              {" · "}
                              {other.allDay || isMultiDay(other)
                                ? occurrenceLabel(other, day)
                                : `${formatTime(other.start)}–${formatTime(other.end)}`}
                            </span>
                          </li>
                        ))}
                    </ul>
                    {conflicts.length > 3 && (
                      <p>+{conflicts.length - 3} more overlapping plans</p>
                    )}
                  </div>
                )}
              </div>
              {(repeat !== "none" || multiDay) && (
                <p className="event-conflicts-scope">
                  Overlaps are checked up to one year from the start date.
                </p>
              )}
              <Field label="Notes">
                <textarea
                  name="notes"
                  rows={3}
                  placeholder="Anything to bring or remember?"
                  defaultValue={editor.item?.notes}
                  maxLength={2000}
                />
              </Field>
            </>
          )}
          {editor.kind === "task" && (
            <>
              <Field label="What needs doing?">
                <input
                  name="title"
                  placeholder="e.g. Water the plants"
                  defaultValue={editor.item?.title}
                  required
                  maxLength={150}
                  autoFocus
                />
              </Field>
              <Field label="Who’s on it?">
                <select
                  name="memberId"
                  defaultValue={
                    editor.item?.memberId ?? editor.memberId ?? currentMemberId
                  }
                >
                  {memberOptions}
                </select>
              </Field>
              <div className="form-grid">
                <Field label="Due date">
                  <input
                    name="due"
                    type="date"
                    defaultValue={
                      editor.item?.due ?? editor.date ?? dateKey(new Date())
                    }
                    required
                  />
                </Field>
                <Field label="Priority">
                  <select
                    name="priority"
                    defaultValue={editor.item?.priority ?? "normal"}
                  >
                    <option value="normal">Whenever you can</option>
                    <option value="high">Important</option>
                  </select>
                </Field>
              </div>
              <Field label="Repeat">
                <select
                  name="choreRepeat"
                  value={choreRepeat}
                  onChange={(e) =>
                    setChoreRepeat(
                      e.target.value as (typeof choreRepeats)[number],
                    )
                  }
                >
                  {choreRepeats.map((r) => (
                    <option key={r} value={r}>
                      {choreRepeatLabels[r]}
                    </option>
                  ))}
                </select>
              </Field>
              {choreRepeat !== "none" && (
                <div className="field">
                  <span>Take turns (optional)</span>
                  <div className="member-picker">
                    {data.members.map((m) => {
                      const turn = turns.indexOf(m.id);
                      return (
                        <button
                          type="button"
                          className={`member-chip ${turn >= 0 ? "selected" : ""}`}
                          key={m.id}
                          aria-pressed={turn >= 0}
                          onClick={() =>
                            setTurns(
                              turn >= 0
                                ? turns.filter((id) => id !== m.id)
                                : [...turns, m.id],
                            )
                          }
                        >
                          {turn >= 0 ? (
                            <span className="turn-number">{turn + 1}</span>
                          ) : (
                            <Avatar member={m} small />
                          )}
                          {m.name}
                        </button>
                      );
                    })}
                  </div>
                  <small className="form-hint">
                    {turns.length >= 2
                      ? `Each time it’s done, it passes to the next person: ${turns
                          .map(
                            (id) => data.members.find((m) => m.id === id)?.name,
                          )
                          .join(" → ")}.`
                      : "Pick two or more people to share it, in turn."}
                  </small>
                </div>
              )}
            </>
          )}
          {editor.kind === "shopping" && (
            <>
              <Field label="What do we need?">
                <input
                  name="name"
                  placeholder="e.g. Fresh strawberries"
                  defaultValue={editor.item?.name}
                  required
                  maxLength={150}
                  autoFocus
                />
              </Field>
              <Field label="How much?">
                <input
                  name="quantity"
                  placeholder="e.g. 1 punnet"
                  defaultValue={editor.item?.quantity}
                  maxLength={50}
                />
              </Field>
            </>
          )}
          {editor.kind === "note" && (
            <>
              <Field label="Give your note a title">
                <input
                  name="title"
                  placeholder="Title"
                  defaultValue={editor.item?.title}
                  required
                  maxLength={150}
                  autoFocus
                />
              </Field>
              <Field label="What would you like to share?">
                <textarea
                  name="body"
                  rows={5}
                  placeholder="What would you like to say?"
                  defaultValue={editor.item?.body}
                  required
                  maxLength={2000}
                />
              </Field>
              <Field label="From">
                <select
                  name="memberId"
                  defaultValue={editor.item?.memberId ?? currentMemberId}
                >
                  {memberOptions}
                </select>
              </Field>
              {colorPicker}
              <label className="inline-check">
                <input
                  type="checkbox"
                  name="pinned"
                  defaultChecked={editor.item?.pinned}
                />{" "}
                Pin this to the top of the board
              </label>
            </>
          )}
          {editor.kind === "member" && (
            <>
              <Field label="Name">
                <input
                  name="name"
                  placeholder="Name"
                  defaultValue={editor.item?.name}
                  required
                  maxLength={150}
                  autoFocus
                />
              </Field>
              <div className="form-grid">
                <Field label="Role">
                  <select
                    name="role"
                    defaultValue={editor.item?.role ?? "Parent"}
                  >
                    {["Parent", "Kid", "Grandparent", "Family", "Pet"].map(
                      (r) => (
                        <option key={r}>{r}</option>
                      ),
                    )}
                  </select>
                </Field>
                <Field label="Favourite emoji">
                  <input
                    name="emoji"
                    defaultValue={editor.item?.emoji ?? "🌻"}
                    maxLength={10}
                  />
                </Field>
              </div>
              {colorPicker}
              <p className="form-hint">
                Their colour will help everyone spot their events and chores.
              </p>
              {linkedAccount && (
                <p className="form-hint">
                  This profile belongs to {linkedAccount.name}’s account. To
                  remove it, first remove their access under People with access
                  in Family settings.
                </p>
              )}
            </>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <FormActions
            onClose={onClose}
            saving={saving}
            label={item ? "Save changes" : `Add ${titles[editor.kind]}`}
            onDelete={
              !item
                ? undefined
                : editor.kind !== "member"
                  ? remove
                  : data.members.length > 1 && !linkedAccount
                    ? () => setRemoving(true)
                    : undefined
            }
            deleteLabel={editor.kind === "member" ? "Remove" : "Delete"}
          />
        </form>
      )}
      {editor.kind === "event" && editor.item && !editor.rescheduleFrom && (
        <EventCollaboration event={editor.item} day={editor.day} open={open} />
      )}
    </Modal>
  );
}

function RemoveMember({
  member,
  onCancel,
  onDone,
}: {
  member: Member;
  onCancel: () => void;
  onDone: () => void;
}) {
  const { data, applyWithUndo, currentMemberId } = usePlanner();
  const others = data.members.filter((m) => m.id !== member.id);
  const [heir, setHeir] = useState(
    others.find((m) => m.id === currentMemberId)?.id ?? others[0].id,
  );
  const [saving, setSaving] = useState(false);
  const owned = ownedBy(data, member.id);
  const parts = [
    [owned.tasks.length, "chore"],
    [owned.events.length, "event"],
    [owned.notes.length, "note"],
  ] as const;
  const summary = parts
    .filter(([n]) => n > 0)
    .map(([n, word]) => `${n} ${word}${n === 1 ? "" : "s"}`)
    .join(", ");
  async function confirm() {
    setSaving(true);
    const ok = await applyWithUndo(
      removeMemberChanges(data, member.id, heir),
      `${member.name} removed.`,
    );
    setSaving(false);
    if (ok) onDone();
  }
  return (
    <div>
      <p className="settings-description">
        Remove {member.name} from {data.settings.familyName}?{" "}
        {summary
          ? `They have ${summary} to hand over, and they’ll be taken off any shared events.`
          : "They have no chores, notes or events of their own."}
      </p>
      {summary && (
        <Field label={`Who takes over from ${member.name}?`}>
          <select value={heir} onChange={(e) => setHeir(e.target.value)}>
            {others.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <div className="form-actions">
        <span />
        <button type="button" className="button secondary" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button danger"
          onClick={confirm}
          disabled={saving}
        >
          {saving ? "Removing…" : `Remove ${member.name}`}
        </button>
      </div>
    </div>
  );
}

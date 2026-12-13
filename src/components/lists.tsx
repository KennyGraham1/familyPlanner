"use client";
import { useState } from "react";
import {
  CheckCheck,
  CheckSquare,
  Clock3,
  Download,
  Flag,
  MoreHorizontal,
  Pin,
  Plus,
  Search,
  ShoppingBasket,
  Repeat2,
  Sparkles,
  StickyNote,
} from "lucide-react";
import { choreRepeatLabels, dateKey, formatDate, uid } from "@/lib/data";
import { guessAisle } from "@/lib/shopping";
import { matchScore } from "@/lib/text-search";
import { downloadFile } from "@/lib/download";
import { cheer, nextInTurn, setChoreDone, starsThisWeek } from "@/lib/chores";
import { usePlanner } from "./planner-provider";
import { Avatar, CheckButton, EmptyState } from "./ui";
import type { ViewProps } from "./overview";

export function Shopping({ open }: ViewProps) {
  const { data, apply, applyWithUndo, notify, toggleShopping } = usePlanner();
  const [name, setName] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All items");
  const done = data.shopping.filter((i) => i.done).length;
  // One list: still to buy first, then what's in the bag.
  const visible = data.shopping
    .filter(
      (i) =>
        matchScore(i.name, i.quantity, search) > 0 &&
        (filter === "All items" ||
          (filter === "To buy" && !i.done) ||
          (filter === "In the bag" && i.done)),
    )
    .sort((a, b) => Number(a.done) - Number(b.done));
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const value = {
      id: uid(),
      name: name.trim(),
      quantity: "",
      // Not shown, but kept so the data stays valid.
      category: guessAisle(name, data.shopping) ?? "Other",
      done: false,
    };
    if (await apply({ collection: "shopping", action: "upsert", value })) {
      setName("");
      notify(`${value.name} added to the list.`);
    }
  }
  async function clearBought() {
    const items = data.shopping.filter((i) => i.done);
    await applyWithUndo(
      items.map((i) => ({
        collection: "shopping",
        action: "remove",
        id: i.id,
      })),
      `${items.length} bought ${items.length === 1 ? "item" : "items"} cleared.`,
    );
  }
  function exportList() {
    const content = data.shopping
      .filter((i) => !i.done)
      .map((i) => `☐ ${i.name}${i.quantity ? " — " + i.quantity : ""}`)
      .join("\n");
    downloadFile(
      "kinfolk-shopping.txt",
      `${data.settings.familyName} — Shopping list\n\n${content}`,
      "text/plain;charset=utf-8",
    );
    notify("Your shopping list is ready to share.");
  }
  return (
    <>
      <form className="quick-add-form card" onSubmit={add}>
        <Plus size={20} />
        <input
          name="item"
          aria-label="New shopping item"
          placeholder="Add an item…"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={150}
          enterKeyHint="done"
          autoComplete="off"
          required
        />
        <button className="button primary" type="submit">
          Add item <Plus size={16} />
        </button>
      </form>
      <div className="view-toolbar">
        <div className="segmented-control">
          {["All items", "To buy", "In the bag"].map((f) => (
            <button
              key={f}
              className={filter === f ? "active" : ""}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
        <div className="toolbar-actions">
          <label className="search-field compact">
            <Search size={16} />
            <input
              placeholder="Find an item…"
              aria-label="Search shopping list"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <button
            className="icon-button bordered"
            aria-label="Download shopping list"
            title="Download shopping list"
            onClick={exportList}
          >
            <Download size={18} />
          </button>
          {done > 0 && (
            <button
              className="button secondary small-button"
              onClick={clearBought}
            >
              <CheckCheck size={16} />
              Clear bought
            </button>
          )}
        </div>
      </div>
      {visible.length > 0 && (
        <section className="card shopping-list">
          {visible.map((item) => (
            <div
              className={`shopping-item ${item.done ? "is-done" : ""}`}
              key={item.id}
            >
              <CheckButton
                done={item.done}
                label={`Bought ${item.name}`}
                onClick={() => void toggleShopping(item.id)}
              />
              {/* A bigger target for ticking off; the checkbox is the accessible control. */}
              <button
                className="shopping-item-name"
                tabIndex={-1}
                aria-hidden="true"
                onClick={() => void toggleShopping(item.id)}
              >
                {item.name}
                <small>{item.quantity}</small>
              </button>
              <button
                className="icon-button small row-edit"
                aria-label={`Edit ${item.name}`}
                onClick={() => open({ kind: "shopping", item })}
              >
                <MoreHorizontal size={18} />
              </button>
            </div>
          ))}
        </section>
      )}
      {!visible.length && (
        <EmptyState
          icon={ShoppingBasket}
          title={search ? "Nothing by that name" : "The list is empty"}
          text={
            search
              ? "Try another search."
              : "Add what you need above, or send ingredients over from your meal plan."
          }
        />
      )}
    </>
  );
}

export function Chores({ open }: ViewProps) {
  const { data, apply, applyWithUndo } = usePlanner();
  const stars = starsThisWeek(data);
  const nameOf = (id: string) => data.members.find((m) => m.id === id)?.name;
  const [filter, setFilter] = useState("To do");
  const [member, setMember] = useState("all");
  const today = dateKey(new Date());
  const total = data.tasks.length,
    done = data.tasks.filter((t) => t.done).length;
  const visible = data.tasks.filter(
    (t) =>
      (member === "all" || t.memberId === member) &&
      (filter === "All chores" ||
        (filter === "To do" && !t.done) ||
        (filter === "Done" && t.done) ||
        (filter === "Due today" && t.due <= today && !t.done)),
  );
  return (
    <>
      <div className="view-toolbar">
        <div className="segmented-control">
          {["To do", "Due today", "Done", "All chores"].map((f) => (
            <button
              key={f}
              className={filter === f ? "active" : ""}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
        </div>
        <select
          className="standalone-select"
          aria-label="Filter chores by person"
          value={member}
          onChange={(e) => setMember(e.target.value)}
        >
          <option value="all">The whole family</option>
          {data.members.map((m) => (
            <option value={m.id} key={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </div>
      <div className="chore-columns">
        {data.members
          .filter((m) => member === "all" || m.id === member)
          .map((m) => {
            const tasks = visible
              .filter((t) => t.memberId === m.id)
              .sort(
                (a, b) =>
                  Number(b.priority === "high") -
                    Number(a.priority === "high") || a.due.localeCompare(b.due),
              );
            const memberTasks = data.tasks.filter((t) => t.memberId === m.id);
            const memberDone = memberTasks.filter((t) => t.done).length;
            return (
              <section className="card chore-column" key={m.id}>
                <div className={`chore-column-heading ${m.color}`}>
                  <Avatar member={m} />
                  <div className="chore-person">
                    <h3>
                      {m.name}
                      {stars[m.id] ? (
                        <span
                          className="stars"
                          aria-label={`${stars[m.id]} ${stars[m.id] === 1 ? "star" : "stars"} this week`}
                        >
                          ⭐ {stars[m.id]}
                        </span>
                      ) : null}
                    </h3>
                    {memberTasks.length > 0 ? (
                      <>
                        <small>
                          {memberDone === memberTasks.length
                            ? "All done!"
                            : `${memberDone} of ${memberTasks.length} done`}
                        </small>
                        <span
                          className="person-progress"
                          role="progressbar"
                          aria-label={`${m.name}’s chores done`}
                          aria-valuemin={0}
                          aria-valuemax={memberTasks.length}
                          aria-valuenow={memberDone}
                        >
                          <span
                            style={{
                              width: `${(memberDone / memberTasks.length) * 100}%`,
                            }}
                          />
                        </span>
                      </>
                    ) : (
                      <small>No chores yet</small>
                    )}
                  </div>
                  <span>{m.emoji}</span>
                </div>
                <div className="chore-column-body">
                  {tasks.map((task) => (
                    <div
                      className={`chore-task ${task.done ? "is-done" : ""}`}
                      key={task.id}
                    >
                      <div>
                        <CheckButton
                          done={task.done}
                          label={`Complete ${task.title}`}
                          onClick={() =>
                            void (task.done
                              ? apply(setChoreDone(task.id, false))
                              : applyWithUndo(
                                  setChoreDone(task.id, true),
                                  cheer(data.tasks, task, m.name),
                                ))
                          }
                        />
                        <button
                          className="task-title"
                          onClick={() => open({ kind: "task", item: task })}
                        >
                          {task.title}
                        </button>
                      </div>
                      <div className="chore-task-meta">
                        <span
                          className={
                            !task.done && task.due < today ? "overdue" : ""
                          }
                        >
                          <Clock3 size={12} />
                          {task.due === today ? "Today" : formatDate(task.due)}
                          {!task.done && task.due < today ? " · overdue" : ""}
                        </span>
                        {task.priority === "high" && (
                          <span className="priority-tag">
                            <Flag size={11} />
                            Important
                          </span>
                        )}
                        {task.repeat && (
                          <span className="repeat-tag">
                            <Repeat2 size={12} />
                            {choreRepeatLabels[task.repeat]}
                            {task.rotation &&
                              !task.done &&
                              ` · next: ${nameOf(nextInTurn(task))}`}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                  {!tasks.length && (
                    <div className="column-empty">
                      <Sparkles size={22} />
                      <span>Nothing here</span>
                    </div>
                  )}
                </div>
                <button
                  className="add-subtle"
                  onClick={() => open({ kind: "task", memberId: m.id })}
                >
                  <Plus size={16} /> Add a chore
                </button>
              </section>
            );
          })}
      </div>
      {total > 0 && done === total && (
        <div className="celebration">
          <CheckSquare size={23} />
          <h3>All chores done</h3>
          <p>Nice work, everyone.</p>
        </div>
      )}
    </>
  );
}

export function Board({ open }: ViewProps) {
  const { data, apply, notify } = usePlanner();
  const [filter, setFilter] = useState("All notes");
  const notes = [...data.notes]
    .filter((n) => filter === "All notes" || n.pinned)
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) ||
        b.createdAt.localeCompare(a.createdAt),
    );
  return (
    <>
      <div className="view-toolbar">
        <div className="segmented-control">
          {["All notes", "Pinned"].map((f) => (
            <button
              key={f}
              className={filter === f ? "active" : ""}
              onClick={() => setFilter(f)}
            >
              {f === "Pinned" && <Pin size={13} />} {f}
            </button>
          ))}
        </div>
      </div>
      <div className="notes-grid">
        {notes.map((n) => (
          <article key={n.id} className={`note-card ${n.color}`}>
            <div className="note-top">
              <span>
                {n.pinned ? (
                  <>
                    <Pin size={13} /> PINNED
                  </>
                ) : (
                  <StickyNote size={18} />
                )}
              </span>
              <div>
                <button
                  className="icon-button small"
                  title={n.pinned ? "Unpin note" : "Pin note"}
                  aria-label={`${n.pinned ? "Unpin" : "Pin"} ${n.title}`}
                  onClick={async () => {
                    if (
                      await apply({
                        collection: "notes",
                        action: "upsert",
                        value: { ...n, pinned: !n.pinned },
                      })
                    )
                      notify(
                        n.pinned ? "Note unpinned." : "Pinned to the top.",
                      );
                  }}
                >
                  <Pin size={16} fill={n.pinned ? "currentColor" : "none"} />
                </button>
                <button
                  className="icon-button small"
                  aria-label={`Edit ${n.title}`}
                  onClick={() => open({ kind: "note", item: n })}
                >
                  <MoreHorizontal size={18} />
                </button>
              </div>
            </div>
            <button
              className="note-content"
              onClick={() => open({ kind: "note", item: n })}
            >
              <h3>{n.title}</h3>
              <p>{n.body}</p>
            </button>
            <div className="note-footer">
              <Avatar
                member={data.members.find((m) => m.id === n.memberId)}
                small
              />
              <span>{data.members.find((m) => m.id === n.memberId)?.name}</span>
              <small>{formatDate(new Date(n.createdAt))}</small>
            </div>
          </article>
        ))}
        <button
          className="new-note-card"
          onClick={() => open({ kind: "note" })}
        >
          <span>
            <Plus size={26} />
          </span>
          <h3>New note</h3>
        </button>
      </div>
      {!notes.length && filter === "Pinned" && (
        <EmptyState
          icon={Pin}
          title="Your favourites belong here"
          text="Pin a note to keep it at the top of your family board."
        />
      )}
    </>
  );
}

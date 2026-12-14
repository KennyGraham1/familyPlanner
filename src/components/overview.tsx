"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MapPin,
  Navigation,
  PartyPopper,
  Plus,
  ShoppingBasket,
  StickyNote,
  Utensils,
  Users,
} from "lucide-react";
import {
  addDays,
  dateKey,
  eventsOn,
  formatDate,
  formatTime,
  fromKey,
  shiftDate,
  isMultiDay,
  nextUp,
  occurrenceLabel,
  allRecipes,
  startOfWeek,
  type FamilyEvent,
  type Meal,
  type Recipe,
} from "@/lib/data";
import { directionsUrl } from "@/lib/places";
import { cheer, choresForDay, setChoreDone } from "@/lib/chores";
import { EventResponsibilities } from "./event-tools";
import { useMealPicker } from "./meals";
import { InstallCard } from "./install-card";
import { usePlanner } from "./planner-provider";
import {
  Avatar,
  AvatarGroup,
  CheckButton,
  EmptyState,
  SectionHeader,
} from "./ui";
import type { Editor } from "./forms";

export type View =
  | "overview"
  | "calendar"
  | "meals"
  | "shopping"
  | "chores"
  | "board"
  | "settings"
  | "tools";
export type ViewProps = {
  navigate: (view: View, day?: string, slot?: Meal["slot"]) => void;
  open: (editor: Editor) => void;
  openRecipe: (recipe: Recipe) => void;
};
export function EventRow({
  event,
  day,
  onClick,
}: {
  event: FamilyEvent;
  /** The day being shown, for multi-day and all-day labels. */
  day: string;
  onClick: () => void;
}) {
  const { data } = usePlanner();
  const members = data.members.filter((m) => event.memberIds.includes(m.id));
  const color =
    members.length === data.members.length
      ? "lavender"
      : (members[0]?.color ?? "lavender");
  return (
    <button className={`event-row ${color}-event`} onClick={onClick}>
      <span className="event-time">
        <strong>{occurrenceLabel(event, day)}</strong>
        {!event.allDay && !isMultiDay(event) && (
          <small>{formatTime(event.end)}</small>
        )}
      </span>
      <span className="event-stripe" />
      <span className="event-detail">
        <strong>{event.title}</strong>
        <EventResponsibilities event={event} />
        <small>
          <MapPin size={12} />
          {event.location || event.category}
        </small>
      </span>
      <AvatarGroup members={members} />
      <ChevronRight className="event-arrow" size={16} />
    </button>
  );
}
/** The current time, refreshed every half minute for countdowns. */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return now;
}
function countdown(minutes: number) {
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `in ${hours} h${rest ? ` ${rest} min` : ""}`;
}
function UpNext({
  open,
  now,
  selectedDay,
}: Pick<ViewProps, "open"> & { now: Date; selectedDay: string }) {
  const { data } = usePlanner();
  const next = nextUp(data, now);
  if (!next)
    return (
      <div className="up-next empty">
        <span className="up-next-label">Up next</span>
        <strong>Nothing planned for the next two weeks</strong>
        <button
          className="text-button"
          onClick={() => open({ kind: "event", date: selectedDay })}
        >
          <Plus size={14} /> Add an event
          {selectedDay !== dateKey(now) && ` on ${formatDate(selectedDay)}`}
        </button>
      </div>
    );
  const { event, day, ongoing, minutesUntil } = next;
  const members = data.members.filter((m) => event.memberIds.includes(m.id));
  const tomorrow = dateKey(addDays(now, 1));
  const when = ongoing
    ? event.allDay || isMultiDay(event)
      ? occurrenceLabel(event, day)
      : `Until ${formatTime(event.end)}`
    : minutesUntil !== null
      ? `${formatTime(event.start)} · ${countdown(minutesUntil)}`
      : `${day === tomorrow ? "Tomorrow" : formatDate(day, { weekday: "long", day: "numeric", month: "short" })} · ${occurrenceLabel(event, day)}`;
  return (
    <div className={`up-next ${ongoing ? "ongoing" : ""}`}>
      <button
        className="up-next-main"
        onClick={() => open({ kind: "event", item: event, day })}
      >
        <span className="up-next-label">
          {ongoing ? "Happening now" : "Up next"}
        </span>
        <strong>{event.title}</strong>
        <span className="up-next-when">
          <Clock3 size={14} /> {when}
        </span>
        {event.location && (
          <span className="up-next-where">
            <MapPin size={14} /> {event.location}
          </span>
        )}
      </button>
      <div className="up-next-side">
        <AvatarGroup members={members} />
        {event.location && (
          <a
            className="up-next-directions"
            href={directionsUrl(event.location, event.place)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Navigation size={14} /> Directions
          </a>
        )}
      </div>
    </div>
  );
}
export type DaySelection = {
  day?: string;
  selectDay: (day?: string) => void;
};

function WeekPicker({
  selectedDay,
  today,
  selectDay,
}: {
  selectedDay: string;
  today: string;
  selectDay: DaySelection["selectDay"];
}) {
  const { data } = usePlanner();
  const start = startOfWeek(
    fromKey(selectedDay),
    data.settings.weekStartsMonday,
  );
  const choose = (key: string) => selectDay(key === today ? undefined : key);
  return (
    <section className="card week-picker" aria-label="Choose a day">
      <div className="week-label">
        <h2 aria-live="polite" aria-atomic="true">
          {selectedDay === today
            ? "Today"
            : formatDate(selectedDay, { weekday: "long" })}
          <span>
            {formatDate(selectedDay, {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </span>
        </h2>
        {selectedDay !== today && (
          <button className="text-button" onClick={() => selectDay()}>
            Back to today
          </button>
        )}
      </div>
      <button
        className="icon-button"
        aria-label="Previous week"
        onClick={() => choose(shiftDate(selectedDay, -7))}
      >
        <ChevronLeft size={18} />
      </button>
      <div className="week-strip">
        {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((date) => {
          const key = dateKey(date);
          const count = eventsOn(data, key).length;
          return (
            <button
              key={key}
              aria-pressed={key === selectedDay}
              aria-current={key === today ? "date" : undefined}
              aria-label={`${formatDate(date, { dateStyle: "full" })}, ${count} ${count === 1 ? "event" : "events"}`}
              onClick={() => choose(key)}
            >
              <small>{formatDate(date, { weekday: "short" })}</small>
              <strong>{date.getDate()}</strong>
              <span className="day-dots" aria-hidden="true">
                {Array.from({ length: Math.min(count, 3) }, (_, i) => (
                  <i key={i} />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <button
        className="icon-button"
        aria-label="Next week"
        onClick={() => choose(shiftDate(selectedDay, 7))}
      >
        <ChevronRight size={18} />
      </button>
    </section>
  );
}

function DayMeals({
  day,
  navigate,
}: Pick<ViewProps, "navigate"> & { day: string }) {
  const { data } = usePlanner();
  const [slot, setSlot] = useState<Meal["slot"]>("Dinner");
  const { openMeal, picker } = useMealPicker(slot);
  const meals = data.meals.filter((m) => m.date === day);
  const meal = meals.find((m) => m.slot === slot);
  const recipe = allRecipes(data).find((r) => r.id === meal?.recipeId);
  const viewRecipe = () => openMeal(day, recipe);
  return (
    <section className="card dinner-card">
      <SectionHeader
        icon={Utensils}
        title={`Meals · ${formatDate(day)}`}
        action="Meal plan"
        onAction={() => navigate("meals", day, slot)}
      />
      <div
        className="segmented-control meal-slots"
        role="group"
        aria-label="Meal"
      >
        {(["Breakfast", "Lunch", "Dinner"] as const).map((name) => {
          const planned = meals.some((m) => m.slot === name);
          return (
            <button
              key={name}
              className={slot === name ? "active" : ""}
              aria-pressed={slot === name}
              onClick={() => setSlot(name)}
            >
              {name}
              {planned && <Check size={14} aria-label="Planned" />}
            </button>
          );
        })}
      </div>
      {recipe ? (
        <>
          <button className="dinner-photo" onClick={viewRecipe}>
            <img src={recipe.image} alt={recipe.name} />
          </button>
          <div className="dinner-detail">
            <h3>{recipe.name}</h3>
            <div className="recipe-meta">
              <span>
                <Clock3 size={14} />
                {recipe.time} min
              </span>
              <span>
                <Users size={14} />
                Serves {meal?.servings ?? recipe.servings}
              </span>
              <span className="diet-tag">{recipe.category}</span>
            </div>
            <div className="meal-actions">
              <button className="button soft-purple" onClick={viewRecipe}>
                View recipe <ArrowRight size={16} />
              </button>
              <button
                className="button secondary"
                onClick={() => openMeal(day)}
              >
                Swap meal
              </button>
            </div>
          </div>
        </>
      ) : (
        <EmptyState
          icon={meal?.note ? StickyNote : Utensils}
          title={meal?.note ?? `No ${slot.toLowerCase()} planned`}
          text={
            meal?.note
              ? `${slot} · ${formatDate(day)}`
              : `Choose a recipe or add a note for ${formatDate(day)}.`
          }
          action={
            <button className="button primary" onClick={() => openMeal(day)}>
              {meal?.note ? "Change meal" : `Plan ${slot.toLowerCase()}`}
            </button>
          }
        />
      )}
      {picker}
    </section>
  );
}

function DayChores({
  selectedDay,
  today,
  navigate,
  open,
}: Pick<ViewProps, "navigate" | "open"> & {
  selectedDay: string;
  today: string;
}) {
  const { data, apply, applyWithUndo } = usePlanner();
  const [expanded, setExpanded] = useState(false);
  const tasks = choresForDay(data.tasks, selectedDay, today);
  const done = tasks.filter((t) => t.done).length;
  return (
    <section className="card chores-preview">
      <SectionHeader
        icon={CheckSquare}
        title={
          selectedDay === today
            ? "Today’s chores"
            : `Chores · ${formatDate(selectedDay)}`
        }
        action="All chores"
        onAction={() => navigate("chores")}
      />
      {tasks.length === 0 ? (
        <p className="no-chores">No chores due on {formatDate(selectedDay)}.</p>
      ) : (
        <>
          <div className="chore-progress">
            {done === tasks.length ? (
              <span className="all-done">
                <PartyPopper size={16} /> All done. Nice work, everyone!
              </span>
            ) : (
              <strong>
                {done}/{tasks.length} done
              </strong>
            )}
          </div>
          <div
            className="progress-track"
            role="progressbar"
            aria-label="Completed chores"
            aria-valuenow={done}
            aria-valuemin={0}
            aria-valuemax={tasks.length}
          >
            <span
              style={{
                width: `${(done / tasks.length) * 100}%`,
              }}
            />
          </div>
          <div className="task-list">
            {tasks.slice(0, expanded ? tasks.length : 5).map((task) => (
              <div
                className={`task-row ${task.done ? "is-done" : ""}`}
                key={task.id}
              >
                <CheckButton
                  done={task.done}
                  label={`Complete ${task.title}`}
                  onClick={() =>
                    void (task.done
                      ? apply(setChoreDone(task.id, false))
                      : applyWithUndo(
                          setChoreDone(task.id, true),
                          cheer(
                            tasks,
                            task,
                            data.members.find((m) => m.id === task.memberId)
                              ?.name ?? "everyone",
                          ),
                        ))
                  }
                />
                <button
                  className="task-title"
                  onClick={() => open({ kind: "task", item: task })}
                >
                  {task.title}
                  {!task.done && task.due < today && (
                    <small>Overdue · {formatDate(task.due)}</small>
                  )}
                  {!task.done &&
                    task.priority === "high" &&
                    task.due >= today && <small>Important</small>}
                </button>
                <Avatar
                  member={data.members.find((m) => m.id === task.memberId)}
                  small
                />
              </div>
            ))}
          </div>
          {tasks.length > 5 && (
            <button
              className="text-button more-chores"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show fewer chores" : `Show ${tasks.length - 5} more`}
            </button>
          )}
        </>
      )}
      <button
        className="add-subtle"
        onClick={() => open({ kind: "task", date: selectedDay })}
      >
        <Plus size={16} /> Add a chore
      </button>
    </section>
  );
}

export function Overview({
  navigate,
  open,
  day,
  selectDay,
}: ViewProps & DaySelection) {
  const { data, toggleShopping, currentMemberId } = usePlanner();
  const now = useNow();
  const today = dateKey(now);
  const selectedDay = day ?? today;
  const current =
    data.members.find((m) => m.id === currentMemberId) ?? data.members[0];
  const todayEvents = eventsOn(data, today);
  const selectedEvents =
    selectedDay === today ? todayEvents : eventsOn(data, selectedDay);
  const remainingTasks = data.tasks.filter((t) => t.due <= today && !t.done);
  const remainingShopping = data.shopping.filter((i) => !i.done);
  const greeting =
    now.getHours() < 12
      ? "Good morning"
      : now.getHours() < 17
        ? "Good afternoon"
        : "Good evening";
  const note = [...data.notes].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      b.createdAt.localeCompare(a.createdAt),
  )[0];
  return (
    <>
      <section className="welcome-banner">
        <div className="welcome-copy">
          <span className="date-eyebrow">
            <span className="status-dot" />
            {formatDate(now, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </span>
          <h1>
            {greeting}, {current.name}
            <span className="greeting-sun" aria-hidden="true">
              ☀
            </span>
          </h1>
          <div className="welcome-summary">
            <button onClick={() => navigate("calendar")}>
              <CalendarDays size={15} />
              <strong>{todayEvents.length}</strong>{" "}
              <span>{todayEvents.length === 1 ? "event" : "events"} today</span>
            </button>
            <button onClick={() => navigate("chores")}>
              <CheckSquare size={15} />
              <strong>{remainingTasks.length}</strong>{" "}
              <span>
                {remainingTasks.length === 1 ? "chore" : "chores"} due
              </span>
            </button>
            <button onClick={() => navigate("shopping")}>
              <ShoppingBasket size={15} />
              <strong>{remainingShopping.length}</strong> <span>to buy</span>
            </button>
          </div>
          <UpNext open={open} now={now} selectedDay={selectedDay} />
          <button
            className="button primary heading-action"
            onClick={() => open({ kind: "quick", date: selectedDay })}
          >
            <Plus size={17} /> Add something
          </button>
        </div>
        <div className="welcome-art">
          <img
            src="/images/family-breakfast-personal.webp"
            alt="A cartoon of the family: two parents, their boys aged 10 and 6, and baby girl enjoying breakfast in a sunny kitchen"
            fetchPriority="high"
          />
        </div>
      </section>
      <InstallCard />
      <WeekPicker
        selectedDay={selectedDay}
        today={today}
        selectDay={selectDay}
      />
      <div className="dashboard-grid">
        <section className="card schedule-card">
          <SectionHeader
            icon={CalendarDays}
            title="Schedule"
            action="View calendar"
            onAction={() => navigate("calendar", selectedDay)}
          />
          <div className="event-list">
            {selectedEvents.length ? (
              selectedEvents.map((event) => (
                <EventRow
                  key={event.id}
                  event={event}
                  day={selectedDay}
                  onClick={() =>
                    open({ kind: "event", item: event, day: selectedDay })
                  }
                />
              ))
            ) : (
              <EmptyState
                icon={CalendarDays}
                title="No events planned"
                text={`Your calendar is clear for ${formatDate(selectedDay)}.`}
              />
            )}
          </div>
          <button
            className="add-subtle"
            onClick={() => open({ kind: "event", date: selectedDay })}
          >
            <Plus size={16} /> Add an event
          </button>
        </section>
        <DayMeals day={selectedDay} navigate={navigate} />
        <DayChores
          key={selectedDay}
          selectedDay={selectedDay}
          today={today}
          navigate={navigate}
          open={open}
        />
        <section className="card shopping-preview">
          <SectionHeader
            icon={ShoppingBasket}
            title="Shopping"
            action="View list"
            onAction={() => navigate("shopping")}
          />
          <div className="shopping-mini-list">
            {remainingShopping.slice(0, 4).map((item) => (
              <div className="shopping-mini-row" key={item.id}>
                <CheckButton
                  done={false}
                  label={`Bought ${item.name}`}
                  onClick={() => void toggleShopping(item.id)}
                />
                <span>{item.name}</span>
                <small>{item.quantity}</small>
              </div>
            ))}
            {remainingShopping.length === 0 && (
              <p className="all-done">
                <Check size={18} /> Everything’s in the bag!
              </p>
            )}
          </div>
          <div className="shopping-preview-footer">
            <span>
              {remainingShopping.length}{" "}
              {remainingShopping.length === 1 ? "item" : "items"} to pick up
            </span>
            <button
              className="text-button"
              onClick={() => open({ kind: "shopping" })}
            >
              <Plus size={14} /> Add item
            </button>
          </div>
        </section>
      </div>
      {note && (
        <section className={`board-preview ${note.color}`}>
          <span className="board-preview-icon">
            <StickyNote size={24} />
          </span>
          <div>
            <span className="mini-label">
              A NOTE FROM{" "}
              {data.members
                .find((m) => m.id === note.memberId)
                ?.name.toUpperCase()}
            </span>
            <h3>{note.title}</h3>
            <p>{note.body}</p>
          </div>
          <button
            className="button note-button"
            onClick={() => navigate("board")}
          >
            Family board <ArrowRight size={15} />
          </button>
        </section>
      )}
    </>
  );
}

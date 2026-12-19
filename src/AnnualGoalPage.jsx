import { useEffect, useMemo, useRef, useState } from "react";
import {
  deleteAnnualGoal,
  loadAnnualGoal,
  saveAnnualGoal,
} from "./annualGoalStorage.js";

const MAX_GOAL_AMOUNT = 1_000_000_000;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

function formatKs(amount) {
  return new Intl.NumberFormat("en-US").format(amount);
}

function formatCompactKs(amount) {
  return `${formatKs(amount)} Ks`;
}

function formatMonthCountdown(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return `${days}d ${String(hours).padStart(2, "0")}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

function getMonths(startYear, startMonth) {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(startYear, startMonth + index, 1);
    return {
      label: date.toLocaleDateString("en-US", { month: "long" }),
      monthIndex: date.getMonth(),
      year: date.getFullYear(),
    };
  });
}

function drawRoundedRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}

function drawWrappedText(context, text, x, y, maxWidth, lineHeight) {
  const words = text.split(/\s+/).filter(Boolean);
  let line = "";

  words.forEach((word) => {
    const nextLine = line ? `${line} ${word}` : word;
    if (context.measureText(nextLine).width > maxWidth && line) {
      context.fillText(line, x, y);
      line = word;
      y += lineHeight;
    } else {
      line = nextLine;
    }
  });

  if (line) {
    context.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function AnnualGoalPage({
  onGoalChange,
  temporaryMonthOffset = 0,
  temporaryTestMode = false,
}) {
  const [goal, setGoal] = useState(null);
  const [currentMonthStart, setCurrentMonthStart] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [pageError, setPageError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [isGoalFormOpen, setIsGoalFormOpen] = useState(false);
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [titleInput, setTitleInput] = useState("");
  const [descriptionInput, setDescriptionInput] = useState("");
  const [targetInput, setTargetInput] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [imageError, setImageError] = useState("");
  const [formError, setFormError] = useState("");
  const [savedImageUrl, setSavedImageUrl] = useState("");
  const [selectedImageUrl, setSelectedImageUrl] = useState("");
  const [monthToEdit, setMonthToEdit] = useState(null);
  const [monthAmountInput, setMonthAmountInput] = useState("");
  const [monthError, setMonthError] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const imageInputRef = useRef(null);
  const [removeImage, setRemoveImage] = useState(false);

  useEffect(() => {
    const now = new Date();
    setCurrentMonthStart(
      temporaryTestMode
        ? new Date(now.getFullYear(), now.getMonth() + temporaryMonthOffset, 1)
        : new Date(now.getFullYear(), now.getMonth(), 1),
    );

    if (temporaryTestMode) return undefined;

    const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const timeoutId = window.setTimeout(() => {
      const current = new Date();
      setCurrentMonthStart(
        new Date(current.getFullYear(), current.getMonth(), 1),
      );
    }, nextMonthStart.getTime() - now.getTime() + 100);

    return () => window.clearTimeout(timeoutId);
  }, [temporaryMonthOffset, temporaryTestMode]);

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    setPageError("");

    loadAnnualGoal()
      .then((savedGoal) => {
        if (isCurrent) setGoal(savedGoal);
      })
      .catch((error) => {
        console.error("Could not read the 12-month goal from IndexedDB.", error);
        if (isCurrent) {
          setPageError(
            "The saved goal could not be loaded from this browser. Check IndexedDB access and try again.",
          );
        }
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, [loadAttempt]);

  useEffect(() => {
    if (!goal?.image) {
      setSavedImageUrl("");
      return;
    }

    const objectUrl = URL.createObjectURL(goal.image);
    setSavedImageUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [goal?.image]);

  useEffect(() => {
    if (!imageFile) {
      setSelectedImageUrl("");
      return;
    }

    const objectUrl = URL.createObjectURL(imageFile);
    setSelectedImageUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [imageFile]);

  const months = useMemo(
    () => (goal ? getMonths(goal.startYear, goal.startMonth) : []),
    [goal?.startMonth, goal?.startYear],
  );
  const hasLockedMonths = months.some(
    (month) => new Date(month.year, month.monthIndex, 1) > currentMonthStart,
  );
  const [countdownNow, setCountdownNow] = useState(() => Date.now());
  const savedAmount = goal
    ? goal.monthlyAmounts.reduce((sum, amount) => sum + amount, 0)
    : 0;
  const monthsWithSavings = goal
    ? goal.monthlyAmounts.filter((amount) => amount > 0).length
    : 0;
  const remainingAmount = goal?.target !== null && goal
    ? Math.max(0, goal.target - savedAmount)
    : null;
  const percentComplete = goal?.target
    ? Math.min(100, Math.round((savedAmount / goal.target) * 100))
    : 0;

  useEffect(() => {
    if (!hasLockedMonths) return undefined;

    const intervalId = window.setInterval(() => {
      setCountdownNow(Date.now());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [hasLockedMonths]);

  function openGoalForm(edit = false) {
    setIsEditingGoal(edit);
    setTitleInput(edit && goal ? goal.title : "");
    setDescriptionInput(edit && goal ? goal.description : "");
    setTargetInput(edit && goal?.target !== null && goal ? String(goal.target) : "");
    setImageFile(null);
    setImageError("");
    setFormError("");
    setRemoveImage(false);
    setIsGoalFormOpen(true);
  }

  function handleImageChange(event) {
    const file = event.target.files?.[0] ?? null;
    setImageError("");
    setImageFile(null);
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setImageError("Choose a PNG, JPG, or WebP image.");
      return;
    }
    if (file.size > MAX_IMAGE_SIZE) {
      setImageError("Choose an image smaller than 5 MB.");
      return;
    }

    setImageFile(file);
    setRemoveImage(false);
  }

  async function submitGoal(event) {
    event.preventDefault();
    const title = titleInput.trim();
    const description = descriptionInput.trim();
    const target = targetInput.trim() ? Number(targetInput) : null;

    if (!title) {
      setFormError("Enter a title for your goal.");
      return;
    }
    if (
      target !== null &&
      (!Number.isSafeInteger(target) ||
        target < 1 ||
        target > MAX_GOAL_AMOUNT)
    ) {
      setFormError("Enter a price from 1 to 1,000,000,000 Ks or leave it blank.");
      return;
    }
    if (description.length > 500) {
      setFormError("Keep the description under 500 characters.");
      return;
    }

    const startDate = new Date();
    const nextGoal = {
      title,
      description,
      target,
      startYear: isEditingGoal
        ? goal.startYear
        : startDate.getFullYear(),
      startMonth: isEditingGoal ? goal.startMonth : startDate.getMonth(),
      monthlyAmounts: isEditingGoal
        ? goal.monthlyAmounts
        : Array(12).fill(0),
      image: removeImage ? null : imageFile ?? (isEditingGoal ? goal.image : null),
    };

    setIsSaving(true);
    setFormError("");
    try {
      await saveAnnualGoal(nextGoal);
      setGoal(nextGoal);
      onGoalChange(nextGoal);
      setPageError("");
      setIsGoalFormOpen(false);
      setImageFile(null);
      setRemoveImage(false);
    } catch (error) {
      console.error("Could not save the 12-month goal to IndexedDB.", error);
      setFormError(
        "Your goal could not be saved. Check browser storage and try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  function openMonthForm(index) {
    const month = months[index];
    if (
      !month ||
      new Date(month.year, month.monthIndex, 1) > currentMonthStart
    ) {
      return;
    }

    setMonthToEdit(index);
    setMonthAmountInput(
      goal.monthlyAmounts[index] ? String(goal.monthlyAmounts[index]) : "",
    );
    setMonthError("");
  }

  async function submitMonthAmount(event) {
    event.preventDefault();
    const month = monthToEdit === null ? null : months[monthToEdit];
    if (
      !month ||
      new Date(month.year, month.monthIndex, 1) > currentMonthStart
    ) {
      setMonthError("This month is locked until its calendar month begins.");
      return;
    }

    const amount = Number(monthAmountInput);
    if (
      !Number.isSafeInteger(amount) ||
      amount < 0 ||
      amount > MAX_GOAL_AMOUNT
    ) {
      setMonthError("Enter a whole amount from 0 to 1,000,000,000 Ks.");
      return;
    }

    const monthlyAmounts = [...goal.monthlyAmounts];
    monthlyAmounts[monthToEdit] = amount;
    const nextGoal = { ...goal, monthlyAmounts };

    setIsSaving(true);
    setMonthError("");
    try {
      await saveAnnualGoal(nextGoal);
      setGoal(nextGoal);
      onGoalChange(nextGoal);
      setMonthToEdit(null);
      setPageError("");
    } catch (error) {
      console.error("Could not save the monthly amount to IndexedDB.", error);
      setMonthError(
        "This month's amount could not be saved. Check browser storage and try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function confirmGoalAction() {
    setIsSaving(true);
    setPageError("");
    try {
      if (confirmation === "reset") {
        const nextGoal = { ...goal, monthlyAmounts: Array(12).fill(0) };
        await saveAnnualGoal(nextGoal);
        setGoal(nextGoal);
        onGoalChange(nextGoal);
      } else if (confirmation === "delete") {
        await deleteAnnualGoal();
        setGoal(null);
        onGoalChange(null);
      }
      setConfirmation("");
    } catch (error) {
      console.error("Could not update the 12-month goal in IndexedDB.", error);
      setPageError(
        "The goal could not be updated. Check browser storage and try again.",
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function downloadGoalPng() {
    if (!goal) return;

    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 1510;
    const context = canvas.getContext("2d");
    if (!context) {
      setDownloadError("PNG export is unavailable in this browser.");
      return;
    }

    let imageBitmap = null;
    try {
      if (goal.image) imageBitmap = await createImageBitmap(goal.image);

      const background = context.createLinearGradient(0, 0, 1200, 1510);
      background.addColorStop(0, "#fff7fa");
      background.addColorStop(1, "#fce4ed");
      context.fillStyle = background;
      context.fillRect(0, 0, canvas.width, canvas.height);

      context.fillStyle = "#a44d6e";
      context.textAlign = "center";
      context.font = '800 18px "DM Sans", sans-serif';
      context.fillText("PIGGY SAVE · MONTHLY SAVINGS GOAL", 600, 58);
      context.fillStyle = "#873554";
      context.font = '800 48px "Manrope", sans-serif';
      context.fillText(goal.title, 600, 126, 1060);

      context.textAlign = "left";
      context.fillStyle = "#765a67";
      context.font = '500 18px "DM Sans", sans-serif';
      const description = goal.description
        ? `${goal.description.slice(0, 137)}${goal.description.length > 137 ? "…" : ""}`
        : "A little saved each month.";
      drawWrappedText(context, description, 80, 170, 1040, 27);

      drawRoundedRect(context, 72, 218, 1056, 248, 24);
      context.fillStyle = "rgba(255, 255, 255, 0.88)";
      context.fill();
      if (imageBitmap) {
        context.save();
        drawRoundedRect(context, 92, 238, 350, 208, 18);
        context.clip();
        context.drawImage(imageBitmap, 92, 238, 350, 208);
        context.restore();
      } else {
        context.fillStyle = "#fff0f5";
        drawRoundedRect(context, 92, 238, 350, 208, 18);
        context.fill();
        context.textAlign = "center";
        context.fillStyle = "#bd6687";
        context.font = '800 28px "Manrope", sans-serif';
        context.fillText("12 MONTHS", 267, 352);
        context.textAlign = "left";
      }

      const summaryX = 490;
      context.fillStyle = "#a4788a";
      context.font = '700 15px "DM Sans", sans-serif';
      context.fillText("SAVED", summaryX, 272);
      context.fillText(
        goal.target === null ? "MONTHS WITH SAVINGS" : "TARGET",
        summaryX + 300,
        272,
      );
      context.fillStyle = "#6d2948";
      context.font = '800 28px "Manrope", sans-serif';
      context.fillText(formatCompactKs(savedAmount), summaryX, 314);
      context.fillStyle = "#a4788a";
      context.font = '700 15px "DM Sans", sans-serif';
      context.fillText(
        goal.target === null ? "12-MONTH JOURNEY" : "REMAINING",
        summaryX,
        365,
      );
      context.fillStyle = "#6d2948";
      context.font = '800 24px "Manrope", sans-serif';
      if (goal.target === null) {
        context.fillText(`${monthsWithSavings} / 12 months`, summaryX + 300, 314);
        context.fillText(
          `${monthsWithSavings} of 12 months`,
          summaryX,
          400,
        );
      } else {
        context.fillText(formatCompactKs(goal.target), summaryX + 300, 314);
        context.fillText(formatCompactKs(remainingAmount), summaryX, 400);
      }
      drawRoundedRect(context, summaryX, 420, 540, 16, 8);
      context.fillStyle = "#f7dce6";
      context.fill();
      const progressWidth =
        goal.target === null
          ? (540 * monthsWithSavings) / 12
          : (540 * percentComplete) / 100;
      if (progressWidth > 0) {
        drawRoundedRect(
          context,
          summaryX,
          420,
          progressWidth,
          16,
          8,
        );
        context.fillStyle = "#bd6687";
        context.fill();
      }

      const monthWidth = 328;
      const monthHeight = 208;
      const columnGap = 28;
      const rowGap = 22;
      const startX = 72;
      const startY = 500;
      months.forEach((month, index) => {
        const column = index % 3;
        const row = Math.floor(index / 3);
        const x = startX + column * (monthWidth + columnGap);
        const y = startY + row * (monthHeight + rowGap);
        drawRoundedRect(context, x, y, monthWidth, monthHeight, 20);
        context.fillStyle = "rgba(255, 255, 255, 0.86)";
        context.fill();
        context.textAlign = "left";
        context.fillStyle = "#a4788a";
        context.font = '700 14px "DM Sans", sans-serif';
        context.fillText(`MONTH ${String(index + 1).padStart(2, "0")}`, x + 24, y + 42);
        context.fillStyle = "#6d2948";
        context.font = '800 22px "Manrope", sans-serif';
        context.fillText(month.label, x + 24, y + 82, monthWidth - 48);
        context.fillStyle = "#8d5368";
        context.font = '500 16px "DM Sans", sans-serif';
        context.fillText(String(month.year), x + 24, y + 112);
        context.fillStyle = "#873554";
        context.font = '800 25px "Manrope", sans-serif';
        context.fillText(
          formatCompactKs(goal.monthlyAmounts[index]),
          x + 24,
          y + 160,
        );
      });

      context.textAlign = "center";
      context.fillStyle = "#8d5368";
      context.font = '500 14px "DM Sans", sans-serif';
      context.fillText("Saved on this device · Piggy Save", 600, 1455);

      const link = document.createElement("a");
      link.download = `${goal.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")}-12-month-savings.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
      setDownloadError("");
    } catch (error) {
      console.error("Could not create the 12-month savings PNG.", error);
      setDownloadError(
        "The PNG could not be created. Please try again in this browser.",
      );
    } finally {
      imageBitmap?.close();
    }
  }

  if (isLoading) {
    return (
      <section aria-live="polite" className="annual-goal-empty">
        <p>Loading your monthly goal…</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="annual-goal-page-title" className="annual-goal-page">
      <header className="annual-goal-heading">
        <span className="about-kicker">Monthly savings goal</span>
        <h1 id="annual-goal-page-title">A little saved each month adds up.</h1>
        <p>Set a goal, record your monthly savings, and watch your progress grow.</p>
      </header>

      {pageError && (
        <div className="annual-goal-alert" role="alert">
          <span>{pageError}</span>
          {!goal && (
            <button
              className="annual-text-button"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              type="button"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {!goal && !pageError && (
        <section className="annual-goal-empty">
          <div aria-hidden="true" className="annual-empty-art">
            12
          </div>
          <h2>Start your monthly goal</h2>
          <p>
            Add a title and optional price, then track savings across all 12
            months. Your savings are stored privately in this browser.
          </p>
          <button
            className="annual-primary-button"
            onClick={() => openGoalForm()}
            type="button"
          >
            Create a savings goal
          </button>
        </section>
      )}

      {goal && (
        <>
          <div className="annual-goal-layout">
            <section aria-label="Goal details and progress" className="annual-goal-card">
              <div className="annual-goal-image">
                {savedImageUrl ? (
                  <img alt={`${goal.title} goal`} src={savedImageUrl} />
                ) : (
                  <div aria-hidden="true" className="annual-image-placeholder">
                    <span>YOUR GOAL</span>
                  </div>
                )}
              </div>
              <div className="annual-goal-details">
                <p className="annual-goal-eyebrow">MY MONTHLY GOAL</p>
                <h2>{goal.title}</h2>
                {goal.description && <p className="annual-goal-description">{goal.description}</p>}
                <p className="annual-goal-period">
                  {months[0]?.label} {months[0]?.year} – {months[11]?.label}{" "}
                  {months[11]?.year}
                </p>
              </div>

              <div className="annual-progress-section">
                <div className="annual-progress-label">
                  <strong>
                    {goal.target === null
                      ? `${monthsWithSavings} of 12 months saved`
                      : `${percentComplete}% saved`}
                  </strong>
                  <span>{formatCompactKs(savedAmount)}</span>
                </div>
                <div
                  aria-label={
                    goal.target === null
                      ? `${monthsWithSavings} of 12 months with savings`
                      : `${percentComplete}% of goal saved`
                  }
                  aria-valuemax={goal.target === null ? 12 : 100}
                  aria-valuemin="0"
                  aria-valuenow={
                    goal.target === null ? monthsWithSavings : percentComplete
                  }
                  className="progress-track"
                  role="progressbar"
                >
                  <div
                    className="progress-fill"
                    style={{
                      width: `${
                        goal.target === null
                          ? (monthsWithSavings / 12) * 100
                          : percentComplete
                      }%`,
                    }}
                  />
                </div>
                {goal.target !== null && (
                  <div className="annual-goal-totals">
                    <div>
                      <span>Target</span>
                      <strong>{formatCompactKs(goal.target)}</strong>
                    </div>
                    <div>
                      <span>Still to save</span>
                      <strong>{formatCompactKs(remainingAmount)}</strong>
                    </div>
                  </div>
                )}
              </div>

              <div className="annual-goal-actions">
                <button
                  className="annual-secondary-button"
                  onClick={() => openGoalForm(true)}
                  type="button"
                >
                  Edit goal
                </button>
                <button
                  className="annual-secondary-button"
                  onClick={downloadGoalPng}
                  type="button"
                >
                  Download PNG
                </button>
                <button
                  className="annual-secondary-button"
                  onClick={() => setConfirmation("reset")}
                  type="button"
                >
                  Reset savings
                </button>
                <button
                  className="annual-danger-button"
                  onClick={() => setConfirmation("delete")}
                  type="button"
                >
                  Delete goal
                </button>
              </div>
              {downloadError && (
                <p className="annual-goal-alert" role="alert">
                  {downloadError}
                </p>
              )}
            </section>

            <section aria-label="Monthly savings" className="annual-month-section">
              <div className="annual-month-heading">
                <div>
                  <p className="annual-goal-eyebrow">YOUR SAVINGS JOURNEY</p>
                  <h2>12 months</h2>
                </div>
                <p>
                  Months unlock on their calendar start date; past months stay
                  editable.
                </p>
              </div>
              <div className="annual-month-grid">
                {months.map((month, index) => {
                  const amount = goal.monthlyAmounts[index];
                  const unlockDate = new Date(
                    month.year,
                    month.monthIndex,
                    1,
                  );
                  const isLocked = unlockDate > currentMonthStart;
                  const countdown = formatMonthCountdown(
                    unlockDate.getTime() - countdownNow,
                  );
                  return (
                    <button
                      aria-label={
                        isLocked
                          ? `${month.label} ${month.year}: locked until ${month.label} 1, ${month.year}. Opens in ${countdown}.`
                          : `${month.label} ${month.year}: ${formatCompactKs(amount)} saved. Edit amount.`
                      }
                      className={`annual-month-card ${amount > 0 ? "annual-month-card-saved" : ""} ${isLocked ? "annual-month-card-locked" : ""}`}
                      disabled={isLocked}
                      key={`${month.year}-${month.label}`}
                      onClick={() => openMonthForm(index)}
                      type="button"
                    >
                      <span className="annual-month-number">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="annual-month-name">{month.label}</span>
                      <span className="annual-month-year">{month.year}</span>
                      <strong>
                        {isLocked
                          ? countdown
                          : amount > 0
                            ? formatCompactKs(amount)
                            : "Add savings"}
                      </strong>
                      <span className="annual-month-status">
                        {isLocked
                          ? `Unlocks ${month.label} 1`
                          : amount > 0
                            ? "Recorded · Tap to edit"
                            : "Tap to add"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>
        </>
      )}

      {isGoalFormOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSaving) {
              setIsGoalFormOpen(false);
            }
          }}
        >
          <section
            aria-labelledby="annual-goal-form-title"
            aria-modal="true"
            className="challenge-modal annual-goal-modal"
            role="dialog"
          >
            <button
              aria-label="Close goal form"
              className="modal-close"
              disabled={isSaving}
              onClick={() => setIsGoalFormOpen(false)}
              type="button"
            >
              ×
            </button>
            <p className="annual-goal-eyebrow text-center">
              YOUR NEXT 12 MONTHS
            </p>
            <h2 className="annual-modal-title" id="annual-goal-form-title">
              {isEditingGoal ? "Edit your goal" : "Create a savings goal"}
            </h2>
            <p className="annual-modal-description">
              Add a title and optional price. Without a price, progress follows
              the calendar months where you save. Your 12-month plan starts
              this month and includes the next 11 calendar months.
            </p>
            <form className="annual-goal-form" onSubmit={submitGoal}>
              <label htmlFor="annual-goal-title">Goal title</label>
              <input
                autoFocus
                id="annual-goal-title"
                maxLength={60}
                onChange={(event) => setTitleInput(event.target.value)}
                placeholder="e.g. New laptop"
                required
                value={titleInput}
              />
              <label htmlFor="annual-goal-description">Description</label>
              <textarea
                id="annual-goal-description"
                maxLength={500}
                onChange={(event) => setDescriptionInput(event.target.value)}
                placeholder="Why is this goal important to you?"
                rows={3}
                value={descriptionInput}
              />
              <label htmlFor="annual-goal-target">Goal price (optional)</label>
              <div className="annual-target-input">
                <input
                  id="annual-goal-target"
                  inputMode="numeric"
                  max={MAX_GOAL_AMOUNT}
                  min="1"
                  onChange={(event) => setTargetInput(event.target.value)}
                  placeholder="Leave blank to track 12 months"
                  step="1"
                  type="number"
                  value={targetInput}
                />
                <span>Ks</span>
              </div>
              <label className="annual-upload-label" htmlFor="annual-goal-image">
                <span>Goal image (optional)</span>
                <span>PNG, JPG, or WebP · up to 5 MB</span>
              </label>
              <input
                accept="image/png,image/jpeg,image/webp"
                className="annual-file-input"
                id="annual-goal-image"
                onChange={handleImageChange}
                ref={imageInputRef}
                type="file"
              />
              {(selectedImageUrl || (savedImageUrl && !removeImage)) && (
                <div className="annual-upload-preview">
                  <img
                    alt="Selected goal preview"
                    src={selectedImageUrl || savedImageUrl}
                  />
                  <button
                    className="annual-text-button"
                    onClick={() => {
                      setImageFile(null);
                      setRemoveImage(true);
                      setImageError("");
                      if (imageInputRef.current) {
                        imageInputRef.current.value = "";
                      }
                    }}
                    type="button"
                  >
                    Remove image
                  </button>
                </div>
              )}
              {imageError && (
                <p className="annual-form-error" role="alert">
                  {imageError}
                </p>
              )}
              {formError && (
                <p className="annual-form-error" role="alert">
                  {formError}
                </p>
              )}
              <button
                className="annual-primary-button annual-form-submit"
                disabled={isSaving}
                type="submit"
              >
                {isSaving
                  ? "Saving…"
                  : isEditingGoal
                    ? "Save changes"
                    : "Create monthly goal"}
              </button>
            </form>
          </section>
        </div>
      )}

      {monthToEdit !== null && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSaving) {
              setMonthToEdit(null);
            }
          }}
        >
          <section
            aria-labelledby="annual-month-form-title"
            aria-modal="true"
            className="challenge-modal annual-month-modal"
            role="dialog"
          >
            <button
              aria-label="Close monthly savings form"
              className="modal-close"
              disabled={isSaving}
              onClick={() => setMonthToEdit(null)}
              type="button"
            >
              ×
            </button>
            <p className="annual-goal-eyebrow text-center">
              MONTH {String(monthToEdit + 1).padStart(2, "0")}
            </p>
            <h2 className="annual-modal-title" id="annual-month-form-title">
              {months[monthToEdit]?.label} {months[monthToEdit]?.year}
            </h2>
            <p className="annual-modal-description">
              Enter the total you saved during this month. You can update it
              later.
            </p>
            <form className="annual-goal-form" onSubmit={submitMonthAmount}>
              <label htmlFor="annual-month-amount">Amount saved</label>
              <div className="annual-target-input">
                <input
                  autoFocus
                  id="annual-month-amount"
                  inputMode="numeric"
                  max={MAX_GOAL_AMOUNT}
                  min="0"
                  onChange={(event) => setMonthAmountInput(event.target.value)}
                  placeholder="e.g. 100000"
                  required
                  step="1"
                  type="number"
                  value={monthAmountInput}
                />
                <span>Ks</span>
              </div>
              {monthError && (
                <p className="annual-form-error" role="alert">
                  {monthError}
                </p>
              )}
              <button
                className="annual-primary-button annual-form-submit"
                disabled={isSaving}
                type="submit"
              >
                {isSaving ? "Saving…" : "Save monthly amount"}
              </button>
            </form>
          </section>
        </div>
      )}

      {confirmation && goal && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSaving) {
              setConfirmation("");
            }
          }}
        >
          <section
            aria-labelledby="annual-goal-confirm-title"
            aria-modal="true"
            className="challenge-modal delete-modal"
            role="dialog"
          >
            <button
              aria-label="Cancel"
              className="modal-close"
              disabled={isSaving}
              onClick={() => setConfirmation("")}
              type="button"
            >
              ×
            </button>
            <h2
              className="text-center font-display text-2xl font-extrabold text-rose-900"
              id="annual-goal-confirm-title"
            >
              {confirmation === "reset" ? "Reset monthly savings?" : "Delete this goal?"}
            </h2>
            <p className="mt-3 text-center text-sm leading-6 text-slate-600">
              {confirmation === "reset"
                ? "This will clear all 12 monthly amounts but keep your goal details."
                : "This removes the goal, its image, and all monthly amounts from this browser."}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <button
                className="modal-secondary"
                disabled={isSaving}
                onClick={() => setConfirmation("")}
                type="button"
              >
                Cancel
              </button>
              <button
                className="modal-danger"
                disabled={isSaving}
                onClick={confirmGoalAction}
                type="button"
              >
                {isSaving
                  ? "Saving…"
                  : confirmation === "reset"
                    ? "Reset savings"
                    : "Delete goal"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

export default AnnualGoalPage;

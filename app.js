// Three days duration in milliseconds for badge expiration.
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

// Currently editing assignment ID, or null when in Add mode.
let currentEditingId = null;

// Tracks active tab: "planner" or "schedule".
let currentActiveTab = "planner";

// Stores reference to the element that triggered the assignment dialog for restoring focus on close.
let lastFocusedElement = null;

// Tracks whether mousedown originated on the assignment dialog backdrop.
let isBackdropMouseDown = false;

// Stores reference to the element that triggered the calendar import dialog.
let lastCalendarFocusedElement = null;

// Tracks whether mousedown originated on the calendar dialog backdrop.
let isCalendarBackdropMouseDown = false;

// In-memory parsed calendar result for the active preview session.
let currentParsedCalendarResult = null;

// Select mode and bulk delete state on Planner tab.
let isSelectMode = false;
let selectedAssignmentIds = new Set();
let currentFilteredAssignments = [];
let lastUndoDeletedItems = null;
let lastUndoExternalIds = null;
let lastUndoArchivedItems = null;
let lastUndoAction = "delete";
let undoToastTimeout = null;
let isBulkDeleteBackdropMouseDown = false;
let lastBulkDeleteFocusedElement = null;

// Animation & Entrance state tracking (Subtle, fast 150-300ms transitions)
const enteringAssignmentIds = new Set();
let pendingRenderAppTimer = null;
let previousWeeklyProgressPercent = null;
let previousRenderedTab = null;

function markAssignmentEntering(id) {
  enteringAssignmentIds.add(id);
  setTimeout(() => {
    enteringAssignmentIds.delete(id);
  }, 500);
}
window.markAssignmentEntering = markAssignmentEntering;

function scheduleRenderApp(delay = 220) {
  if (pendingRenderAppTimer) {
    clearTimeout(pendingRenderAppTimer);
  }
  const isReduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (isReduced || delay <= 0) {
    pendingRenderAppTimer = null;
    renderApp();
    return;
  }
  pendingRenderAppTimer = setTimeout(() => {
    pendingRenderAppTimer = null;
    renderApp();
  }, delay);
}

// Parses a "YYYY-MM-DD" string into a local Date at midnight.
function parseLocalDate(dateString) {
  if (!dateString || typeof dateString !== "string") return null;
  const parts = dateString.split("-").map(Number);
  if (parts.length < 3 || isNaN(parts[0]) || isNaN(parts[1]) || isNaN(parts[2])) return null;
  const [year, month, day] = parts;
  return new Date(year, month - 1, day);
}

// Formats a "YYYY-MM-DD" string into a human-friendly string like "Oct 5".
function formatDisplayDate(dateString) {
  if (!dateString) return "No due date";
  const localDate = parseLocalDate(dateString);
  if (!localDate) return dateString;
  return localDate.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

window.formatDisplayDate = formatDisplayDate;

// Calculates the whole number of calendar days between today and the target date.
function getDaysOffsetFromToday(dateString) {
  if (!dateString) return 9999;
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const targetDate = parseLocalDate(dateString);
  if (!targetDate) return 9999;
  targetDate.setHours(0, 0, 0, 0);

  const diffMs = targetDate.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

// Generates the badge element for New or Changed status based on timestamps.
function createBadgeElement(assignment) {
  const now = Date.now();

  // Changed badge check (3 days window)
  if (assignment.lastChanged && assignment.previousDueDate && (now - assignment.lastChanged <= THREE_DAYS_MS)) {
    const badge = document.createElement("span");
    badge.className = "badge badge-changed";
    const oldFormatted = formatDisplayDate(assignment.previousDueDate);
    const newFormatted = formatDisplayDate(assignment.dueDate);
    badge.textContent = `Due date changed (Was ${oldFormatted} → now ${newFormatted})`;
    return badge;
  }

  // New badge check (3 days window)
  if (assignment.firstSeen && (now - assignment.firstSeen <= THREE_DAYS_MS)) {
    const badge = document.createElement("span");
    badge.className = "badge badge-new";
    badge.textContent = "New";
    return badge;
  }

  return null;
}

// Builds a safe assignment card element using textContent to prevent HTML injection.
function createAssignmentCard(assignment) {
  const card = document.createElement("article");
  const isSelected = selectedAssignmentIds.has(assignment.id);
  const isEntering = enteringAssignmentIds.has(assignment.id);
  card.className = `assignment-card ${assignment.planned ? "is-planned" : ""} ${isSelectMode ? "is-select-mode" : ""} ${isSelected ? "is-selected" : ""} ${isEntering ? "is-entering" : ""}`.trim();
  card.id = `card-${assignment.id}`;

  if (isSelectMode) {
    card.setAttribute("role", "checkbox");
    card.setAttribute("aria-checked", isSelected ? "true" : "false");
    card.tabIndex = 0;
    card.addEventListener("click", function () {
      toggleCardSelection(assignment.id);
    });
    card.addEventListener("keydown", function (e) {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        toggleCardSelection(assignment.id);
      }
    });
  }

  // Checkbox wrapper
  const checkboxWrapper = document.createElement("div");
  checkboxWrapper.className = "card-checkbox-wrapper";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";

  if (isSelectMode) {
    checkbox.className = "card-select-checkbox";
    checkbox.checked = isSelected;
    checkbox.title = "Select assignment";
    checkbox.setAttribute("aria-label", `Select assignment: ${assignment.title}`);
    checkbox.addEventListener("click", function (e) {
      e.stopPropagation();
    });
    checkbox.addEventListener("change", function () {
      toggleCardSelection(assignment.id);
    });
  } else {
    checkbox.className = "planned-checkbox";
    checkbox.checked = Boolean(assignment.planned);
    checkbox.title = "Mark as planned";
    checkbox.addEventListener("change", function () {
      const isChecked = checkbox.checked;
      checkbox.classList.remove("is-popping");
      void checkbox.offsetWidth;
      checkbox.classList.add("is-popping");
      card.classList.toggle("is-planned", isChecked);

      let prevXp = 0;
      if (window.PopuliGame && typeof window.PopuliGame.computeProgress === "function") {
        try {
          prevXp = window.PopuliGame.computeProgress(getStoredAssignments()).totalXp;
        } catch (gameErr) {}
      }

      toggleAssignmentPlanned(assignment.id);
      updateWeeklyProgressBar();

      let nextProgress = null;
      if (window.PopuliGame && typeof window.PopuliGame.updateUI === "function") {
        try {
          nextProgress = window.PopuliGame.updateUI(getStoredAssignments());
        } catch (gameErr) {
          console.error("Failed to update PopuliGame UI:", gameErr);
        }
      }

      if (isChecked && nextProgress && nextProgress.totalXp > prevXp && window.PopuliMotion && typeof window.PopuliMotion.spawnXpFloat === "function") {
        try {
          window.PopuliMotion.spawnXpFloat(checkbox, nextProgress.totalXp - prevXp);
        } catch (motionErr) {}
      }

      // Instantly update Archive completed button count if visible
      const btnArchiveCompleted = document.getElementById("btn-archive-completed");
      if (btnArchiveCompleted) {
        const activeAssignments = getStoredAssignments().filter(a => !a.archived);
        const selectedCourse = document.getElementById("course-filter") ? document.getElementById("course-filter").value : "all";
        const completedCount = activeAssignments.filter(a => (selectedCourse === "all" || a.courseId === selectedCourse) && Boolean(a.completed || a.planned)).length;
        if (completedCount > 0 && !isSelectMode) {
          btnArchiveCompleted.style.display = "inline-flex";
          btnArchiveCompleted.textContent = `Archive completed (${completedCount})`;
        } else {
          btnArchiveCompleted.style.display = "none";
        }
      }

      scheduleRenderApp(220);
    });
  }
  checkboxWrapper.appendChild(checkbox);

  // Main card content
  const cardMain = document.createElement("div");
  cardMain.className = "card-main";

  // Card header (Course tag, Badges, and Action buttons)
  const header = document.createElement("div");
  header.className = "card-header";

  const course = getCourseById(assignment.courseId);

  const courseTag = document.createElement("span");
  courseTag.className = "course-tag";
  courseTag.textContent = course.code;
  courseTag.title = course.name || course.code;
  header.appendChild(courseTag);

  const badgeElement = createBadgeElement(assignment);
  if (badgeElement) {
    header.appendChild(badgeElement);
  }

  // Card Action Buttons (Edit and Delete) - Hidden in select mode
  if (!isSelectMode) {
    const actionWrapper = document.createElement("div");
    actionWrapper.className = "card-actions";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn-card-action";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      openAssignmentDialog("edit", assignment);
    });

    const archiveBtn = document.createElement("button");
    archiveBtn.type = "button";
    archiveBtn.className = "btn-card-action btn-card-archive";
    archiveBtn.textContent = "Archive";
    archiveBtn.title = "Archive this assignment";
    archiveBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      const isReduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      card.classList.add("card-anim-archive");
      setTimeout(() => {
        const archivedItem = archiveAssignment(assignment.id);
        renderApp();
        showUndoToast(1, "archive", [archivedItem || assignment]);
      }, isReduced ? 0 : 200);
    });

    actionWrapper.appendChild(editBtn);
    actionWrapper.appendChild(archiveBtn);
    header.appendChild(actionWrapper);
  }

  // Title (rendered safely with textContent)
  const titleEl = document.createElement("h3");
  titleEl.className = "card-title";
  titleEl.textContent = assignment.title;

  // Due Date & Course details (rendered safely with textContent)
  const dueInfo = document.createElement("p");
  dueInfo.className = "card-due-date";
  const formattedDueDate = formatDisplayDate(assignment.dueDate);
  const courseFullName = (course.name && course.name !== course.code) ? ` • ${course.name}` : "";
  dueInfo.textContent = `Due: ${formattedDueDate}${courseFullName}`;

  cardMain.appendChild(header);
  cardMain.appendChild(titleEl);
  cardMain.appendChild(dueInfo);

  card.appendChild(checkboxWrapper);
  card.appendChild(cardMain);

  return card;
}

// Toggles the selection state of an assignment card.
function toggleCardSelection(id) {
  if (selectedAssignmentIds.has(id)) {
    selectedAssignmentIds.delete(id);
  } else {
    selectedAssignmentIds.add(id);
  }
  updateSelectActionBar();

  const card = document.getElementById(`card-${id}`);
  if (card) {
    const isSelected = selectedAssignmentIds.has(id);
    card.classList.toggle("is-selected", isSelected);
    card.setAttribute("aria-checked", isSelected ? "true" : "false");
    const chk = card.querySelector(".card-select-checkbox");
    if (chk) chk.checked = isSelected;
  }
}

// Updates the select count and button states in the sticky bottom action bar.
function updateSelectActionBar() {
  const countText = document.getElementById("select-count-text");
  const deleteBtn = document.getElementById("btn-delete-selected");
  const archiveBtn = document.getElementById("btn-archive-selected");
  if (countText) {
    countText.textContent = `${selectedAssignmentIds.size} selected`;
  }
  if (deleteBtn) {
    deleteBtn.disabled = selectedAssignmentIds.size === 0;
  }
  if (archiveBtn) {
    archiveBtn.disabled = selectedAssignmentIds.size === 0;
  }
}

// Enables or disables select mode on the Planner tab.
function setSelectMode(enabled) {
  isSelectMode = enabled;
  const btn = document.getElementById("btn-select-mode");
  if (btn) {
    btn.setAttribute("aria-pressed", isSelectMode ? "true" : "false");
    btn.classList.toggle("is-active", isSelectMode);
  }

  if (!isSelectMode) {
    selectedAssignmentIds.clear();
  }

  renderApp();

  if (!isSelectMode && btn && typeof btn.focus === "function") {
    btn.focus();
  }
}

// Opens the modal dialog to confirm deleting the selected assignments.
function openBulkDeleteConfirm() {
  if (selectedAssignmentIds.size === 0) return;
  lastBulkDeleteFocusedElement = document.activeElement;
  const dialog = document.getElementById("bulk-delete-dialog");
  const msgEl = document.getElementById("bulk-delete-message");
  const allAssignments = getStoredAssignments();
  const selectedItems = allAssignments.filter(a => selectedAssignmentIds.has(a.id));
  const count = selectedItems.length;

  const courseCounts = {};
  selectedItems.forEach(item => {
    const course = getCourseById(item.courseId);
    const code = course ? course.code : "Unknown";
    courseCounts[code] = (courseCounts[code] || 0) + 1;
  });
  const breakdownParts = Object.entries(courseCounts).map(([code, cnt]) => `${code}: ${cnt}`);
  const breakdownStr = breakdownParts.length > 0 ? ` (${breakdownParts.join(", ")})` : "";
  msgEl.textContent = `Delete ${count} assignment${count !== 1 ? "s" : ""}${breakdownStr}? You can undo for 10 seconds.`;

  dialog.showModal();
  const cancelBtn = document.getElementById("bulk-delete-cancel-btn");
  if (cancelBtn) cancelBtn.focus();
}

// Closes the bulk delete confirmation dialog and restores focus.
function closeBulkDeleteConfirm() {
  const dialog = document.getElementById("bulk-delete-dialog");
  if (dialog && dialog.open) {
    dialog.close();
  }
  if (lastBulkDeleteFocusedElement && typeof lastBulkDeleteFocusedElement.focus === "function") {
    lastBulkDeleteFocusedElement.focus();
  }
}

// Executes bulk deletion of selected items, updates undo state, and triggers 10s toast.
function handleBulkDeleteExecute() {
  const idsToDelete = Array.from(selectedAssignmentIds);
  if (idsToDelete.length === 0) return;

  const allAssignments = getStoredAssignments();
  const deletedRecords = allAssignments.filter(a => selectedAssignmentIds.has(a.id));
  const externalIds = deletedRecords.filter(a => a.externalId).map(a => a.externalId);

  // Atomic single write in storage.js
  bulkDeleteAssignments(idsToDelete);

  // Store in memory for undo (replaces any previous undo)
  lastUndoDeletedItems = deletedRecords;
  lastUndoExternalIds = externalIds;

  // Clear selection and exit select mode
  selectedAssignmentIds.clear();
  isSelectMode = false;

  const dialog = document.getElementById("bulk-delete-dialog");
  if (dialog && dialog.open) {
    dialog.close();
  }

  renderApp();
  showUndoToast(deletedRecords.length);
}

// Shows the 10-second undo toast after deletion or archiving.
function showUndoToast(count, action = "delete", items = null, externalIds = null) {
  const toast = document.getElementById("undo-toast");
  const textEl = document.getElementById("undo-toast-text");
  const undoBtn = document.getElementById("btn-undo-delete");
  if (!toast || !textEl) return;

  if (undoToastTimeout) {
    clearTimeout(undoToastTimeout);
    undoToastTimeout = null;
  }

  lastUndoAction = action;
  if (action === "archive") {
    lastUndoArchivedItems = items || [];
    textEl.textContent = `Archived ${count} assignment${count !== 1 ? "s" : ""}.`;
  } else if (action === "restore") {
    lastUndoArchivedItems = items || [];
    textEl.textContent = `Restored ${count} assignment${count !== 1 ? "s" : ""} to Planner.`;
  } else {
    lastUndoDeletedItems = items || [];
    lastUndoExternalIds = externalIds || [];
    textEl.textContent = `Deleted ${count} assignment${count !== 1 ? "s" : ""}.`;
  }

  toast.classList.remove("is-sliding-in");
  void toast.offsetWidth;
  toast.classList.add("is-sliding-in");
  toast.style.display = "flex";

  if (undoBtn && typeof undoBtn.focus === "function") {
    undoBtn.focus();
  }

  undoToastTimeout = setTimeout(function () {
    hideUndoToast();
    lastUndoDeletedItems = null;
    lastUndoExternalIds = null;
    lastUndoArchivedItems = null;
  }, 10000);
}

window.showUndoToast = showUndoToast;

// Hides the undo toast bar.
function hideUndoToast() {
  const toast = document.getElementById("undo-toast");
  if (toast) {
    toast.classList.remove("is-sliding-in");
    toast.style.display = "none";
  }
  if (undoToastTimeout) {
    clearTimeout(undoToastTimeout);
    undoToastTimeout = null;
  }
}

// Handles user clicking the Undo button to restore deleted or archived items.
function handleUndoDelete() {
  if (lastUndoAction === "archive" && lastUndoArchivedItems && lastUndoArchivedItems.length > 0) {
    lastUndoArchivedItems.forEach(item => markAssignmentEntering(item.id));
    bulkRestoreArchivedAssignments(lastUndoArchivedItems);
    hideUndoToast();
    lastUndoArchivedItems = null;
    renderApp();
    return;
  }

  if (lastUndoAction === "restore" && lastUndoArchivedItems && lastUndoArchivedItems.length > 0) {
    bulkArchiveAssignments(lastUndoArchivedItems.map(a => a.id));
    hideUndoToast();
    lastUndoArchivedItems = null;
    renderApp();
    return;
  }

  if (lastUndoDeletedItems && lastUndoDeletedItems.length > 0) {
    lastUndoDeletedItems.forEach(item => markAssignmentEntering(item.id));
    bulkRestoreAssignments(lastUndoDeletedItems, lastUndoExternalIds);
    hideUndoToast();
    lastUndoDeletedItems = null;
    lastUndoExternalIds = null;
    renderApp();

    const btnSelect = document.getElementById("btn-select-mode");
    if (btnSelect && typeof btnSelect.focus === "function") {
      btnSelect.focus();
    }
  }
}

// Populates a section with sorted cards or displays an empty notice.
function renderSection(containerId, countId, itemsList) {
  const container = document.getElementById(containerId);
  const countBadge = document.getElementById(countId);

  container.innerHTML = "";
  countBadge.textContent = itemsList.length;

  // Clean up any previously attached select-mode controls from section header
  const section = container.closest(".section");
  if (section) {
    const titleEl = section.querySelector(".section-title");
    const oldControls = section.querySelectorAll(".section-select-controls, .select-all-overdue-wrap");
    oldControls.forEach(el => el.remove());

    if (isSelectMode && itemsList.length > 0) {
      const controlsWrap = document.createElement("span");
      controlsWrap.className = "section-select-controls";

      const selectAllBtn = document.createElement("button");
      selectAllBtn.type = "button";
      selectAllBtn.className = "section-select-all-btn";
      selectAllBtn.textContent = "Select all";
      selectAllBtn.addEventListener("click", function () {
        itemsList.forEach(item => selectedAssignmentIds.add(item.id));
        renderApp();
      });
      controlsWrap.appendChild(selectAllBtn);
      if (titleEl) {
        titleEl.appendChild(controlsWrap);
      }

      if (section.id === "section-overdue") {
        const overdueWrap = document.createElement("div");
        overdueWrap.className = "select-all-overdue-wrap";

        const overdueBtn = document.createElement("button");
        overdueBtn.type = "button";
        overdueBtn.className = "btn-secondary btn-sm select-all-overdue-btn";
        overdueBtn.textContent = "Select all overdue";
        overdueBtn.addEventListener("click", function () {
          itemsList.forEach(item => selectedAssignmentIds.add(item.id));
          renderApp();
        });
        overdueWrap.appendChild(overdueBtn);
        section.insertBefore(overdueWrap, container);
      }
    }
  }

  if (itemsList.length === 0) {
    const emptyMsg = document.createElement("div");
    emptyMsg.className = "empty-message";
    emptyMsg.textContent = "No assignments in this section.";
    container.appendChild(emptyMsg);
    return;
  }

  itemsList.forEach(function (assignment) {
    const card = createAssignmentCard(assignment);
    container.appendChild(card);
  });
}

// Synchronizes course dropdowns across filter, assignment dialog, and schedule dialog.
function syncAllCourseDropdowns() {
  const courseFilter = document.getElementById("course-filter");
  const formCourseSelect = document.getElementById("form-course");

  const currentFilterValue = courseFilter ? courseFilter.value : "all";
  const currentFormValue = formCourseSelect ? formCourseSelect.value : null;

  const courses = getStoredCourses().sort((a, b) => (a && a.code ? a.code : "").localeCompare(b && b.code ? b.code : "", undefined, { sensitivity: "base" }));

  // Rebuild course filter dropdown
  if (courseFilter) {
    courseFilter.innerHTML = '<option value="all">All Courses</option>';
    courses.forEach(course => {
      const opt = document.createElement("option");
      opt.value = course.id;
      opt.textContent = course.code;
      courseFilter.appendChild(opt);
    });
    if (currentFilterValue === "all" || courses.some(c => c.id === currentFilterValue)) {
      courseFilter.value = currentFilterValue;
    } else {
      courseFilter.value = "all";
    }
  }

  // Rebuild assignment form course dropdown
  if (formCourseSelect) {
    formCourseSelect.innerHTML = "";
    courses.forEach(course => {
      const opt = document.createElement("option");
      opt.value = course.id;
      opt.textContent = `${course.code} - ${course.name}`;
      formCourseSelect.appendChild(opt);
    });

    const addCustomOption = document.createElement("option");
    addCustomOption.value = "__NEW__";
    addCustomOption.textContent = "+ Add New Course...";
    formCourseSelect.appendChild(addCustomOption);

    if (currentFormValue && (courses.some(c => c.id === currentFormValue) || currentFormValue === "__NEW__")) {
      formCourseSelect.value = currentFormValue;
    } else if (courses.length > 0) {
      formCourseSelect.selectedIndex = 0;
    } else {
      formCourseSelect.value = "__NEW__";
    }

    updateNewCourseVisibility();
  }

  // Sync to class dialog dropdown in schedule.js
  if (typeof window.syncClassCourseDropdown === "function") {
    window.syncClassCourseDropdown(courses);
  }
}

// Shows or hides the custom course input fields in the assignment dialog.
function updateNewCourseVisibility() {
  const formCourseSelect = document.getElementById("form-course");
  const newCourseFields = document.getElementById("new-course-fields");
  if (!formCourseSelect || !newCourseFields) return;
  const isCustom = formCourseSelect.value === "__NEW__";
  newCourseFields.style.display = isCustom ? "grid" : "none";
}

// Opens the native modal dialog in either Add or Edit mode and focuses the first field.
function openAssignmentDialog(mode, assignment = null) {
  lastFocusedElement = document.activeElement;
  const dialog = document.getElementById("assignment-dialog");

  const heading = document.getElementById("form-heading");
  const submitBtn = document.getElementById("form-submit-btn");
  const saveAnotherBtn = document.getElementById("form-save-another-btn");
  const newCheckboxRow = document.getElementById("form-new-checkbox-row");
  const changedCheckboxRow = document.getElementById("form-changed-checkbox-row");
  const justPostedCheckbox = document.getElementById("form-just-posted");
  const markChangedCheckbox = document.getElementById("form-mark-changed");

  const titleInput = document.getElementById("form-title");
  const dueDateInput = document.getElementById("form-due-date");
  const courseSelect = document.getElementById("form-course");

  if (mode === "edit" && assignment) {
    currentEditingId = assignment.id;
    heading.textContent = "Edit Assignment";
    submitBtn.textContent = "Save";
    saveAnotherBtn.style.display = "none";

    newCheckboxRow.style.display = "none";
    changedCheckboxRow.style.display = "flex";
    markChangedCheckbox.checked = true;

    titleInput.value = assignment.title;
    dueDateInput.value = assignment.dueDate;

    let matched = false;
    for (let i = 0; i < courseSelect.options.length; i++) {
      if (courseSelect.options[i].value === assignment.courseId) {
        courseSelect.selectedIndex = i;
        matched = true;
        break;
      }
    }
    if (!matched) {
      const course = getCourseById(assignment.courseId);
      courseSelect.value = "__NEW__";
      document.getElementById("new-course-code").value = course.code || "";
      document.getElementById("new-course-name").value = (course.name !== course.code) ? (course.name || "") : "";
    }
  } else {
    currentEditingId = null;
    heading.textContent = "Add Assignment";
    submitBtn.textContent = "Save";
    saveAnotherBtn.style.display = "inline-block";

    newCheckboxRow.style.display = "flex";
    changedCheckboxRow.style.display = "none";
    justPostedCheckbox.checked = false;

    titleInput.value = "";
    if (!dueDateInput.value) {
      dueDateInput.value = formatLocalYYYYMMDD(new Date());
    }
  }

  updateNewCourseVisibility();
  dialog.showModal();
  titleInput.focus();
}

// Closes the assignment modal dialog and restores keyboard focus to the triggering element.
function closeAssignmentDialog() {
  const dialog = document.getElementById("assignment-dialog");
  dialog.close();
  if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
    lastFocusedElement.focus();
  }
}

// Reads and validates inputs from the assignment dialog.
function getValidatedFormValues() {
  const title = document.getElementById("form-title").value.trim();
  const dueDate = document.getElementById("form-due-date").value;
  const courseSelectValue = document.getElementById("form-course").value;

  let courseId = "";

  if (courseSelectValue === "__NEW__") {
    const rawCode = document.getElementById("new-course-code").value;
    const cleanCode = normalizeCourseCode(rawCode);
    const rawName = document.getElementById("new-course-name").value.trim();
    if (!cleanCode) {
      alert("Please enter a course code.");
      return null;
    }
    const courses = getStoredCourses();
    const existing = courses.find(c => normalizeCourseCode(c.code) === cleanCode);
    if (existing) {
      if (rawName && (!existing.name || existing.name === cleanCode)) {
        existing.name = rawName;
        saveStoredCourses(courses);
      }
      courseId = existing.id;
    } else {
      const created = addCourse({ code: cleanCode, name: rawName || cleanCode });
      courseId = created.id;
    }
  } else {
    courseId = courseSelectValue;
    if (!courseId) {
      alert("Please select a course.");
      return null;
    }
  }

  if (!title || !dueDate) {
    alert("Please fill in both a title and due date.");
    return null;
  }

  return { title, dueDate, courseId };
}

// Handles standard form submission (Save) for adding or updating an assignment.
function handleFormSubmit(event) {
  event.preventDefault();

  const values = getValidatedFormValues();
  if (!values) return;

  if (currentEditingId) {
    const markDueDateChanged = document.getElementById("form-mark-changed").checked;
    updateAssignment(currentEditingId, values, markDueDateChanged);
  } else {
    const isJustPosted = document.getElementById("form-just-posted").checked;
    const created = addAssignment({
      courseId: values.courseId,
      title: values.title,
      dueDate: values.dueDate,
      isJustPosted: isJustPosted
    });
    if (created && created.id) {
      markAssignmentEntering(created.id);
    }
  }

  closeAssignmentDialog();
  renderApp();
}

// Handles "Save and add another" by saving the item, keeping course/date, and resetting title.
function handleSaveAndAddAnother() {
  const values = getValidatedFormValues();
  if (!values) return;

  const isJustPosted = document.getElementById("form-just-posted").checked;
  const created = addAssignment({
    courseId: values.courseId,
    title: values.title,
    dueDate: values.dueDate,
    isJustPosted: isJustPosted
  });
  if (created && created.id) {
    markAssignmentEntering(created.id);
  }

  // Keep course and due date intact, clear title and uncheck 'just posted'
  const titleInput = document.getElementById("form-title");
  titleInput.value = "";
  document.getElementById("form-just-posted").checked = false;
  titleInput.focus();

  // Redraw page behind the modal
  renderApp();
}

// Opens the native Calendar Import modal dialog in preview mode.
function openCalendarDialog() {
  lastCalendarFocusedElement = document.activeElement;
  const dialog = document.getElementById("calendar-dialog");
  const fileInput = document.getElementById("calendar-file-input");
  const pasteInput = document.getElementById("calendar-paste-textarea");
  const errorMsg = document.getElementById("calendar-error-msg");
  const previewTarget = document.getElementById("calendar-preview-target");
  const inputGrid = document.querySelector(".ics-input-grid");
  const dialogFooter = document.getElementById("calendar-dialog-footer");
  const cutoffContainer = document.getElementById("ics-cutoff-container");
  const cutoffInput = document.getElementById("calendar-cutoff-date");

  if (fileInput) fileInput.value = "";
  if (pasteInput) pasteInput.value = "";
  if (cutoffInput) cutoffInput.value = "";
  if (cutoffContainer) cutoffContainer.style.display = "none";
  if (inputGrid) inputGrid.style.display = "grid";
  if (dialogFooter) dialogFooter.style.display = "flex";
  if (errorMsg) {
    errorMsg.style.display = "none";
    errorMsg.textContent = "";
  }
  if (previewTarget) {
    previewTarget.innerHTML = "";
    previewTarget.style.display = "none";
  }
  currentParsedCalendarResult = null;

  dialog.showModal();
  if (fileInput) {
    fileInput.focus();
  }
}

// Closes the Calendar Import modal dialog, purges all in-memory calendar text, and restores focus.
function closeCalendarDialog() {
  const dialog = document.getElementById("calendar-dialog");
  const fileInput = document.getElementById("calendar-file-input");
  const pasteInput = document.getElementById("calendar-paste-textarea");
  const errorMsg = document.getElementById("calendar-error-msg");
  const previewTarget = document.getElementById("calendar-preview-target");
  const inputGrid = document.querySelector(".ics-input-grid");
  const dialogFooter = document.getElementById("calendar-dialog-footer");
  const cutoffContainer = document.getElementById("ics-cutoff-container");
  const cutoffInput = document.getElementById("calendar-cutoff-date");

  if (fileInput) fileInput.value = "";
  if (pasteInput) pasteInput.value = "";
  if (cutoffInput) cutoffInput.value = "";
  if (cutoffContainer) cutoffContainer.style.display = "none";
  if (inputGrid) inputGrid.style.display = "grid";
  if (dialogFooter) dialogFooter.style.display = "flex";
  if (errorMsg) {
    errorMsg.style.display = "none";
    errorMsg.textContent = "";
  }
  if (previewTarget) {
    previewTarget.innerHTML = "";
    previewTarget.style.display = "none";
  }
  currentParsedCalendarResult = null;

  if (dialog.open) {
    dialog.close();
  }

  if (lastCalendarFocusedElement && typeof lastCalendarFocusedElement.focus === "function") {
    lastCalendarFocusedElement.focus();
  }
}

// Displays a friendly error message in the calendar dialog and resets preview state.
function showCalendarError(message) {
  const errorMsg = document.getElementById("calendar-error-msg");
  const previewTarget = document.getElementById("calendar-preview-target");
  const inputGrid = document.querySelector(".ics-input-grid");
  const dialogFooter = document.getElementById("calendar-dialog-footer");
  const cutoffContainer = document.getElementById("ics-cutoff-container");

  if (inputGrid) inputGrid.style.display = "grid";
  if (cutoffContainer) cutoffContainer.style.display = "none";
  if (dialogFooter) dialogFooter.style.display = "flex";

  if (errorMsg) {
    errorMsg.textContent = message;
    errorMsg.style.display = "block";
  }
  if (previewTarget) {
    previewTarget.innerHTML = "";
    previewTarget.style.display = "none";
  }
  currentParsedCalendarResult = null;
}

// Handles transitioning from the preview screen to the confirmation summary screen.
function handleReviewImport(parseResult, courseMappings, rowActions, cutoffDate, userModifiedRows) {
  const previewTarget = document.getElementById("calendar-preview-target");
  const dialogFooter = document.getElementById("calendar-dialog-footer");
  const inputGrid = document.querySelector(".ics-input-grid");
  const cutoffContainer = document.getElementById("ics-cutoff-container");

  const importPlan = prepareImportPlan(parseResult, courseMappings, rowActions, cutoffDate);

  // Hide the raw input options, cutoff container, and the outer preview dialog footer while reviewing the confirm summary
  if (inputGrid) inputGrid.style.display = "none";
  if (cutoffContainer) cutoffContainer.style.display = "none";
  if (dialogFooter) dialogFooter.style.display = "none";

  const onConfirm = () => {
    executeImportPlan(importPlan);
    closeCalendarDialog();
    renderApp();
  };

  const onBack = () => {
    if (inputGrid) inputGrid.style.display = "grid";
    if (cutoffContainer) cutoffContainer.style.display = "block";
    if (dialogFooter) dialogFooter.style.display = "flex";
    if (previewTarget) {
      previewTarget.innerHTML = "";
      const previewDOM = buildCalendarPreviewDOM(parseResult, handleReviewImport, courseMappings, rowActions, cutoffDate, userModifiedRows);
      previewTarget.appendChild(previewDOM);
    }
  };

  const onCancel = () => {
    closeCalendarDialog();
  };

  const confirmDOM = buildConfirmSummaryDOM(importPlan, onConfirm, onBack, onCancel);
  if (previewTarget) {
    previewTarget.innerHTML = "";
    previewTarget.appendChild(confirmDOM);
  }
}

// Safely parses calendar text and populates the Stage 1/2 preview table and course mappings.
function processCalendarText(rawText) {
  const errorMsg = document.getElementById("calendar-error-msg");
  const previewTarget = document.getElementById("calendar-preview-target");
  const inputGrid = document.querySelector(".ics-input-grid");
  const dialogFooter = document.getElementById("calendar-dialog-footer");
  const cutoffContainer = document.getElementById("ics-cutoff-container");

  if (inputGrid) inputGrid.style.display = "grid";
  if (dialogFooter) dialogFooter.style.display = "flex";

  if (!rawText || !rawText.trim()) {
    if (errorMsg) {
      errorMsg.style.display = "none";
      errorMsg.textContent = "";
    }
    if (cutoffContainer) {
      cutoffContainer.style.display = "none";
    }
    if (previewTarget) {
      previewTarget.innerHTML = "";
      previewTarget.style.display = "none";
    }
    currentParsedCalendarResult = null;
    return;
  }

  try {
    if (errorMsg) {
      errorMsg.style.display = "none";
      errorMsg.textContent = "";
    }

    const result = parseICSText(rawText);
    currentParsedCalendarResult = result;

    if (previewTarget) {
      previewTarget.innerHTML = "";
      if (result.totalEvents === 0) {
        if (cutoffContainer) cutoffContainer.style.display = "none";
        const noEventsMsg = document.createElement("div");
        noEventsMsg.className = "empty-message";
        noEventsMsg.textContent = "No VEVENT or VTODO components found in this calendar file.";
        previewTarget.appendChild(noEventsMsg);
      } else {
        if (cutoffContainer) cutoffContainer.style.display = "block";
        const cutoffInput = document.getElementById("calendar-cutoff-date");
        const cutoffDate = cutoffInput ? cutoffInput.value : "";
        const previewDOM = buildCalendarPreviewDOM(result, handleReviewImport, null, null, cutoffDate);
        previewTarget.appendChild(previewDOM);
      }
      previewTarget.style.display = "block";
    }
  } catch (err) {
    if (cutoffContainer) cutoffContainer.style.display = "none";
    showCalendarError(err.message || "Failed to parse calendar data.");
  }
}

// Switches between the Planner, Schedule, Courses, Archive, and Guide tabs and toggles views and action buttons.
function switchTab(tabName) {
  currentActiveTab = tabName;

  const plannerTab = document.getElementById("tab-btn-planner");
  const scheduleTab = document.getElementById("tab-btn-schedule");
  const coursesTab = document.getElementById("tab-btn-courses");
  const archiveTab = document.getElementById("tab-btn-archive");
  const guideTab = document.getElementById("tab-btn-guide");

  const plannerPanel = document.getElementById("panel-planner");
  const schedulePanel = document.getElementById("panel-schedule");
  const coursesPanel = document.getElementById("panel-courses");
  const archivePanel = document.getElementById("panel-archive");
  const guidePanel = document.getElementById("panel-guide");

  const topActionBtn = document.getElementById("top-action-btn");

  if (tabName === "planner") {
    if (plannerTab) plannerTab.setAttribute("aria-selected", "true");
    if (scheduleTab) scheduleTab.setAttribute("aria-selected", "false");
    if (coursesTab) coursesTab.setAttribute("aria-selected", "false");
    if (archiveTab) archiveTab.setAttribute("aria-selected", "false");
    if (guideTab) guideTab.setAttribute("aria-selected", "false");

    if (plannerPanel) plannerPanel.style.display = "block";
    if (schedulePanel) schedulePanel.style.display = "none";
    if (coursesPanel) coursesPanel.style.display = "none";
    if (archivePanel) archivePanel.style.display = "none";
    if (guidePanel) guidePanel.style.display = "none";

    topActionBtn.style.display = "inline-block";
    topActionBtn.textContent = "+ Add assignment";
  } else if (tabName === "schedule") {
    if (plannerTab) plannerTab.setAttribute("aria-selected", "false");
    if (scheduleTab) scheduleTab.setAttribute("aria-selected", "true");
    if (coursesTab) coursesTab.setAttribute("aria-selected", "false");
    if (archiveTab) archiveTab.setAttribute("aria-selected", "false");
    if (guideTab) guideTab.setAttribute("aria-selected", "false");

    if (plannerPanel) plannerPanel.style.display = "none";
    if (schedulePanel) schedulePanel.style.display = "block";
    if (coursesPanel) coursesPanel.style.display = "none";
    if (archivePanel) archivePanel.style.display = "none";
    if (guidePanel) guidePanel.style.display = "none";

    topActionBtn.style.display = "inline-block";
    topActionBtn.textContent = "+ Add class";
  } else if (tabName === "courses") {
    if (plannerTab) plannerTab.setAttribute("aria-selected", "false");
    if (scheduleTab) scheduleTab.setAttribute("aria-selected", "false");
    if (coursesTab) coursesTab.setAttribute("aria-selected", "true");
    if (archiveTab) archiveTab.setAttribute("aria-selected", "false");
    if (guideTab) guideTab.setAttribute("aria-selected", "false");

    if (plannerPanel) plannerPanel.style.display = "none";
    if (schedulePanel) schedulePanel.style.display = "none";
    if (coursesPanel) coursesPanel.style.display = "block";
    if (archivePanel) archivePanel.style.display = "none";
    if (guidePanel) guidePanel.style.display = "none";

    topActionBtn.style.display = "inline-block";
    topActionBtn.textContent = "+ Add course";
  } else if (tabName === "archive") {
    if (plannerTab) plannerTab.setAttribute("aria-selected", "false");
    if (scheduleTab) scheduleTab.setAttribute("aria-selected", "false");
    if (coursesTab) coursesTab.setAttribute("aria-selected", "false");
    if (archiveTab) archiveTab.setAttribute("aria-selected", "true");
    if (guideTab) guideTab.setAttribute("aria-selected", "false");

    if (plannerPanel) plannerPanel.style.display = "none";
    if (schedulePanel) schedulePanel.style.display = "none";
    if (coursesPanel) coursesPanel.style.display = "none";
    if (archivePanel) archivePanel.style.display = "block";
    if (guidePanel) guidePanel.style.display = "none";

    topActionBtn.style.display = "none";
    if (typeof window.renderArchiveTab === "function") {
      window.renderArchiveTab();
    }
  } else if (tabName === "guide") {
    if (plannerTab) plannerTab.setAttribute("aria-selected", "false");
    if (scheduleTab) scheduleTab.setAttribute("aria-selected", "false");
    if (coursesTab) coursesTab.setAttribute("aria-selected", "false");
    if (archiveTab) archiveTab.setAttribute("aria-selected", "false");
    if (guideTab) guideTab.setAttribute("aria-selected", "true");

    if (plannerPanel) plannerPanel.style.display = "none";
    if (schedulePanel) schedulePanel.style.display = "none";
    if (coursesPanel) coursesPanel.style.display = "none";
    if (archivePanel) archivePanel.style.display = "none";
    if (guidePanel) guidePanel.style.display = "block";

    topActionBtn.style.display = "none";
    if (window.PopuliGuide && typeof window.PopuliGuide.renderGuideTab === "function") {
      try {
        window.PopuliGuide.renderGuideTab();
      } catch (guideErr) {
        console.error("Failed to render PopuliGuide tab:", guideErr);
      }
    }
  }

  const isTabSwitch = (previousRenderedTab !== null && previousRenderedTab !== tabName);
  const isInitialTabRender = (previousRenderedTab === null);
  previousRenderedTab = tabName;

  // Manage short fade between panels & card stagger only on initial load / tab switches
  const allPanels = [plannerPanel, schedulePanel, coursesPanel, archivePanel, guidePanel];
  if (isTabSwitch) {
    allPanels.forEach(p => {
      if (p) p.classList.remove("is-active-tab");
    });
  }

  let activePanel = null;
  if (tabName === "planner") activePanel = plannerPanel;
  else if (tabName === "schedule") activePanel = schedulePanel;
  else if (tabName === "courses") activePanel = coursesPanel;
  else if (tabName === "archive") activePanel = archivePanel;
  else if (tabName === "guide") activePanel = guidePanel;

  if (activePanel) {
    const isReduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isTabSwitch && !isReduced) {
      void activePanel.offsetWidth;
      activePanel.classList.add("is-active-tab");
    }
    if (window.PopuliMotion && typeof window.PopuliMotion.animateCardEntrance === "function") {
      try {
        window.PopuliMotion.animateCardEntrance(activePanel, {
          isTabSwitch,
          isInitialLoad: isInitialTabRender
        });
      } catch (motionErr) {}
    }
  }

  if (window.PopuliMotion && typeof window.PopuliMotion.updateTabUnderline === "function") {
    try {
      window.PopuliMotion.updateTabUnderline(tabName, { animate: isTabSwitch });
    } catch (motionErr) {}
  }
}

// Determines the local Monday-to-Sunday date range for the current week.
function getLocalCurrentWeekRange() {
  const now = new Date();
  const day = now.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  const dayOffsetToMonday = (day + 6) % 7;

  const mondayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffsetToMonday);
  const sundayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOffsetToMonday + 6);

  const formatKey = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dt = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dt}`;
  };

  return {
    mondayKey: formatKey(mondayDate),
    sundayKey: formatKey(sundayDate)
  };
}

/**
 * Updates the weekly progress bar at the top of the Planner tab.
 * Y is the number of assignments due in the current week (Monday to Sunday).
 * X is how many of those are completed.
 * - Completed items include archived completed items (completed || planned).
 * - Excludes archived items that were not completed.
 * - Safely handles missing/null dueDate without errors.
 * - If Y is 0, displays "Nothing due this week".
 */
function updateWeeklyProgressBar() {
  const container = document.getElementById("weekly-progress-card");
  const textEl = document.getElementById("weekly-progress-text");
  const percentEl = document.getElementById("weekly-progress-percent");
  const trackEl = document.getElementById("weekly-progress-bar");
  const fillEl = document.getElementById("weekly-progress-fill");

  if (!container || !textEl || !trackEl || !fillEl) return;

  const { mondayKey, sundayKey } = getLocalCurrentWeekRange();
  const allAssignments = (typeof getStoredAssignments === "function") ? getStoredAssignments() : [];

  let totalDueThisWeek = 0;
  let completedThisWeek = 0;

  for (const a of allAssignments) {
    // Missing dueDate or not a string: safely skip without error
    if (!a || !a.dueDate || typeof a.dueDate !== "string") continue;
    const due = a.dueDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) continue;
    if (due < mondayKey || due > sundayKey) continue;

    const isCompleted = Boolean(a.completed || a.planned);

    if (a.archived) {
      // Exclude archived items that were not completed
      if (!isCompleted) continue;
      // Include archived completed items in both counts
      totalDueThisWeek++;
      completedThisWeek++;
    } else {
      // Active item due this week
      totalDueThisWeek++;
      if (isCompleted) {
        completedThisWeek++;
      }
    }
  }

  const isInitialLoad = (previousWeeklyProgressPercent === null);

  if (totalDueThisWeek === 0) {
    container.classList.add("is-empty");
    container.classList.remove("is-celebrating");
    textEl.textContent = "Nothing due this week";
    if (percentEl) {
      percentEl.style.display = "none";
      percentEl.textContent = "";
    }
    trackEl.style.display = "none";
    if (window.PopuliMotion && typeof window.PopuliMotion.animateWeeklyFill === "function") {
      try {
        window.PopuliMotion.animateWeeklyFill(fillEl, 0, isInitialLoad);
      } catch (motionErr) {
        fillEl.style.transform = "scaleX(0)";
      }
    } else {
      fillEl.style.transform = "scaleX(0)";
    }
    trackEl.setAttribute("aria-valuenow", "0");
    trackEl.setAttribute("aria-valuemin", "0");
    trackEl.setAttribute("aria-valuemax", "0");
    trackEl.setAttribute("aria-valuetext", "Nothing due this week");
    previousWeeklyProgressPercent = 0;
  } else {
    container.classList.remove("is-empty");
    const percent = Math.min(100, Math.round((completedThisWeek / totalDueThisWeek) * 100));
    const scaleVal = Math.max(0, Math.min(1, completedThisWeek / totalDueThisWeek));
    textEl.textContent = `${completedThisWeek} of ${totalDueThisWeek} done this week`;
    if (percentEl) {
      percentEl.style.display = "inline-block";
      percentEl.textContent = `${percent}%`;
    }
    trackEl.style.display = "block";
    if (window.PopuliMotion && typeof window.PopuliMotion.animateWeeklyFill === "function") {
      try {
        window.PopuliMotion.animateWeeklyFill(fillEl, scaleVal, isInitialLoad);
      } catch (motionErr) {
        fillEl.style.transform = `scaleX(${scaleVal})`;
      }
    } else {
      fillEl.style.transform = `scaleX(${scaleVal})`;
    }
    trackEl.setAttribute("aria-valuenow", String(completedThisWeek));
    trackEl.setAttribute("aria-valuemin", "0");
    trackEl.setAttribute("aria-valuemax", String(totalDueThisWeek));
    trackEl.setAttribute("aria-valuetext", `${completedThisWeek} of ${totalDueThisWeek} done this week (${percent}%)`);

    // Brief glow / pop celebration when weekly progress reaches 100%
    if (percent === 100 && previousWeeklyProgressPercent !== null && previousWeeklyProgressPercent < 100) {
      const isReduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!isReduced) {
        container.classList.remove("is-celebrating");
        void container.offsetWidth;
        container.classList.add("is-celebrating");
        setTimeout(() => {
          container.classList.remove("is-celebrating");
        }, 350);
      }
    }
    previousWeeklyProgressPercent = percent;
  }
}

window.updateWeeklyProgressBar = updateWeeklyProgressBar;
window.getLocalCurrentWeekRange = getLocalCurrentWeekRange;

// Renders all assignment sections, the calendar, and the schedule, preserving active focus.
function renderApp() {
  const assignmentDialog = document.getElementById("assignment-dialog");
  const classDialog = document.getElementById("class-dialog");
  const calendarDialog = document.getElementById("calendar-dialog");
  const isDialogOpen = (assignmentDialog && assignmentDialog.open) || (classDialog && classDialog.open) || (calendarDialog && calendarDialog.open);

  // Capture active focus if dialog is not open
  const activeEl = document.activeElement;
  const activeId = (!isDialogOpen && activeEl) ? activeEl.id : null;
  const activeDateKey = (!isDialogOpen && activeEl && activeEl.dataset) ? activeEl.dataset.dateKey : null;

  const allAssignments = getStoredAssignments();
  const activeAssignments = allAssignments.filter(a => !a.archived);
  const archivedAssignments = allAssignments.filter(a => Boolean(a.archived));
  const allClasses = getStoredClasses();
  const selectedCourse = document.getElementById("course-filter").value;
  const welcomeBox = document.getElementById("welcome-empty-state");

  // Sync courses across assignments, classes, and dialog dropdowns
  syncAllCourseDropdowns();

  // Update weekly progress bar at top of Planner tab
  updateWeeklyProgressBar();

  // Update game layer (XP progress and player level)
  if (window.PopuliGame && typeof window.PopuliGame.updateUI === "function") {
    try {
      window.PopuliGame.updateUI(allAssignments);
    } catch (gameErr) {
      console.error("Failed to update PopuliGame UI:", gameErr);
    }
  }

  // Update signed-out local-save warning banner safely
  if (window.PopuliEssentials && typeof window.PopuliEssentials.updateSignedOutBanner === "function") {
    try {
      window.PopuliEssentials.updateSignedOutBanner();
    } catch (essErr) {}
  }

  // Show welcome state if no assignments exist at all
  if (allAssignments.length === 0) {
    welcomeBox.style.display = "block";
  } else {
    welcomeBox.style.display = "none";
  }

  // Filter items by course filter (only active, non-archived assignments)
  const filtered = activeAssignments.filter(item => {
    return selectedCourse === "all" || item.courseId === selectedCourse;
  });
  currentFilteredAssignments = filtered;

  // Prune any deleted or archived assignment IDs from selection
  const existingActiveIds = new Set(activeAssignments.map(a => a.id));
  for (const id of selectedAssignmentIds) {
    if (!existingActiveIds.has(id)) {
      selectedAssignmentIds.delete(id);
    }
  }

  // Update select mode button and bottom action bar
  const selectBtn = document.getElementById("btn-select-mode");
  const actionBar = document.getElementById("select-action-bar");
  const selectCountText = document.getElementById("select-count-text");
  const btnDeleteSelected = document.getElementById("btn-delete-selected");
  const btnArchiveSelected = document.getElementById("btn-archive-selected");
  const mainCol = document.querySelector(".main-column");

  if (selectBtn) {
    selectBtn.setAttribute("aria-pressed", isSelectMode ? "true" : "false");
    selectBtn.classList.toggle("is-active", isSelectMode);
  }
  if (actionBar) {
    actionBar.style.display = isSelectMode ? "block" : "none";
  }
  if (selectCountText) {
    selectCountText.textContent = `${selectedAssignmentIds.size} selected`;
  }
  if (btnDeleteSelected) {
    btnDeleteSelected.disabled = selectedAssignmentIds.size === 0;
  }
  if (btnArchiveSelected) {
    btnArchiveSelected.disabled = selectedAssignmentIds.size === 0;
  }
  if (mainCol) {
    mainCol.classList.toggle("has-select-bar", isSelectMode);
  }

  // Archive completed button in Planner filter bar
  const completedInView = filtered.filter(a => a.completed || a.planned);
  const btnArchiveCompleted = document.getElementById("btn-archive-completed");
  if (btnArchiveCompleted) {
    if (completedInView.length > 0 && !isSelectMode) {
      btnArchiveCompleted.style.display = "inline-flex";
      btnArchiveCompleted.textContent = `Archive completed (${completedInView.length})`;
    } else {
      btnArchiveCompleted.style.display = "none";
    }
  }

  // Update Archive tab count badge
  const archiveTabCount = document.getElementById("archive-tab-count");
  if (archiveTabCount) {
    archiveTabCount.textContent = archivedAssignments.length;
    archiveTabCount.style.display = archivedAssignments.length > 0 ? "inline-flex" : "none";
  }

  // Buckets
  const overdueList = [];
  const todayList = [];
  const thisWeekList = [];
  const laterList = [];

  filtered.forEach(item => {
    const daysOffset = getDaysOffsetFromToday(item.dueDate);
    if (daysOffset < 0) {
      overdueList.push(item);
    } else if (daysOffset === 0) {
      todayList.push(item);
    } else if (daysOffset >= 1 && daysOffset <= 7) {
      thisWeekList.push(item);
    } else {
      laterList.push(item);
    }
  });

  // Sort each list soonest first by due date
  const dateSorter = (a, b) => {
    if (a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    return a.title.localeCompare(b.title);
  };

  overdueList.sort(dateSorter);
  todayList.sort(dateSorter);
  thisWeekList.sort(dateSorter);
  laterList.sort(dateSorter);

  // Toggle Overdue section visibility (only display when overdue items exist)
  const overdueSection = document.getElementById("section-overdue");
  if (overdueList.length > 0) {
    overdueSection.style.display = "block";
    renderSection("cards-overdue", "count-overdue", overdueList);
  } else {
    overdueSection.style.display = "none";
  }

  renderSection("cards-today", "count-today", todayList);
  renderSection("cards-this-week", "count-this-week", thisWeekList);
  renderSection("cards-later", "count-later", laterList);

  // Redraw month calendar using the same course-filtered active list
  if (typeof window.renderCalendar === "function") {
    window.renderCalendar(filtered);
  }

  // Redraw Schedule tab (weekly grid & class meetings list)
  if (typeof window.renderScheduleTab === "function") {
    window.renderScheduleTab();
  }

  // Redraw Courses tab (course cards list)
  if (typeof window.renderCoursesTab === "function") {
    window.renderCoursesTab();
  }

  // Redraw Archive tab
  if (typeof window.renderArchiveTab === "function") {
    window.renderArchiveTab();
  }

  // Ensure active tab view is preserved
  switchTab(currentActiveTab);

  // Restore keyboard focus only if neither dialog is open
  if (!isDialogOpen) {
    if (activeId && document.getElementById(activeId)) {
      document.getElementById(activeId).focus();
    } else if (activeDateKey) {
      const dayBtn = document.querySelector(`.calendar-day[data-date-key="${activeDateKey}"]`);
      if (dayBtn) {
        dayBtn.focus();
      }
    }
  }
}

// Expose renderApp and openCalendarDialog globally so other modules can trigger unified actions.
window.renderApp = renderApp;
window.openCalendarDialog = openCalendarDialog;

// Connects toolbar, forms, modals, tabs, and initiates first render.
document.addEventListener("DOMContentLoaded", function () {
  // Safe data migration to Version 3
  const migrationResult = runDataMigration();
  if (!migrationResult.success) {
    document.body.innerHTML = `
      <div style="min-height: 100vh; display: flex; align-items: center; justify-content: center; background-color: var(--bg-color, #0f0d12); color: var(--text-main, #ffffff); font-family: var(--font-family, sans-serif); padding: 2rem;">
        <div style="max-width: 540px; background: var(--card-bg, #1a1720); border: 1px solid var(--card-border, #2e2937); border-radius: 8px; padding: 2rem; box-shadow: 0 4px 12px rgba(0,0,0,0.5);">
          <h2 style="margin-top: 0; color: var(--danger-text, #fda4af);">Data Migration Error</h2>
          <p style="color: var(--text-muted, #d4cdd9); line-height: 1.5;">We encountered an issue while upgrading your local data to Version 3. Your existing data has not been modified and has been preserved in a backup snapshot.</p>
          <p style="color: var(--text-dim, #9a92a3); font-size: 0.9rem;">Error details: ${migrationResult.error || "Unknown error"}</p>
          <div style="margin-top: 1.5rem;">
            <button id="btn-download-migration-backup" style="background: var(--primary, #e0b8c8); color: var(--on-primary, #1a1720); border: none; padding: 0.6rem 1.2rem; border-radius: 6px; font-weight: 600; cursor: pointer;">Download my old data</button>
          </div>
        </div>
      </div>
    `;
    const downloadBtn = document.getElementById("btn-download-migration-backup");
    if (downloadBtn) {
      downloadBtn.addEventListener("click", () => {
        const blob = new Blob([migrationResult.snapshotRaw || "{}"], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `populi-planner-pre-migration-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    }
    return;
  }

  const assignmentDialog = document.getElementById("assignment-dialog");

  // Tab switching
  document.getElementById("tab-btn-planner").addEventListener("click", () => switchTab("planner"));
  document.getElementById("tab-btn-schedule").addEventListener("click", () => switchTab("schedule"));
  document.getElementById("tab-btn-courses").addEventListener("click", () => switchTab("courses"));
  const tabBtnArchive = document.getElementById("tab-btn-archive");
  if (tabBtnArchive) tabBtnArchive.addEventListener("click", () => switchTab("archive"));
  const tabBtnGuide = document.getElementById("tab-btn-guide");
  if (tabBtnGuide) tabBtnGuide.addEventListener("click", () => switchTab("guide"));

  // Top action button (+ Add assignment, + Add class, or + Add course)
  document.getElementById("top-action-btn").addEventListener("click", function () {
    if (currentActiveTab === "planner") {
      openAssignmentDialog("add");
    } else if (currentActiveTab === "schedule") {
      if (typeof window.openClassDialog === "function") {
        window.openClassDialog("add");
      }
    } else if (currentActiveTab === "courses") {
      if (typeof window.openCourseDialog === "function") {
        window.openCourseDialog("add");
      }
    }
  });

  // Empty state button
  document.getElementById("btn-empty-add").addEventListener("click", function () {
    openAssignmentDialog("add");
  });

  // Assignment dialog controls
  document.getElementById("form-cancel-btn").addEventListener("click", closeAssignmentDialog);
  document.getElementById("dialog-close-btn").addEventListener("click", closeAssignmentDialog);
  document.getElementById("form-save-another-btn").addEventListener("click", handleSaveAndAddAnother);
  document.getElementById("assignment-form").addEventListener("submit", handleFormSubmit);
  document.getElementById("form-course").addEventListener("change", updateNewCourseVisibility);

  // Safe backdrop click handling for assignment dialog
  assignmentDialog.addEventListener("mousedown", function (event) {
    isBackdropMouseDown = (event.target === assignmentDialog);
  });
  assignmentDialog.addEventListener("click", function (event) {
    if (isBackdropMouseDown && event.target === assignmentDialog) {
      closeAssignmentDialog();
    }
    isBackdropMouseDown = false;
  });

  assignmentDialog.addEventListener("close", function () {
    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
      lastFocusedElement.focus();
    }
  });

  // Course filter change
  document.getElementById("course-filter").addEventListener("change", renderApp);

  // Toolbar: Load Sample Data (loads both assignments and classes)
  document.getElementById("btn-load-sample").addEventListener("click", function () {
    const existingAssignments = getStoredAssignments();
    const existingClasses = getStoredClasses();

    if (existingAssignments.length > 0 || existingClasses.length > 0) {
      if (!confirm("Loading sample data will replace your current assignments and classes. Continue?")) {
        return;
      }
    }

    const courseMap = window.ensureSampleCourses ? window.ensureSampleCourses() : null;
    const freshAssignments = window.getFreshSampleAssignments ? window.getFreshSampleAssignments(courseMap) : [];
    const freshClasses = window.getFreshSampleClasses ? window.getFreshSampleClasses(courseMap) : [];

    saveStoredAssignments(freshAssignments);
    saveStoredClasses(freshClasses);
    renderApp();
  });

  // Toolbar: Clear All Data (clears assignments, classes, and courses)
  document.getElementById("btn-clear-all").addEventListener("click", function () {
    if (confirm("Are you sure you want to clear ALL assignments, classes, and settings? This cannot be undone.")) {
      clearAllData();
      renderApp();
    }
  });

  // Toolbar: Export Backup
  document.getElementById("btn-export").addEventListener("click", function () {
    exportBackup();
  });

  // Toolbar: Import Backup
  const fileInput = document.getElementById("import-file-input");
  document.getElementById("btn-import").addEventListener("click", function () {
    fileInput.value = "";
    fileInput.click();
  });

  fileInput.addEventListener("change", function (event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function (e) {
      const result = validateBackupJSON(e.target.result);
      if (!result.valid) {
        alert("Import Failed:\n" + result.error);
        return;
      }

      let countMsg = "";
      if (result.version === 3) {
        countMsg = `${result.courses.length} courses, ${result.assignments.length} assignments, and ${result.classes.length} class meetings (Version 3 backup)`;
      } else if (result.version === 2) {
        countMsg = `${result.courses.length} courses, ${result.assignments.length} assignments, and ${result.classes.length} class meetings (migrated from Version 2)`;
      } else {
        countMsg = `${result.assignments.length} assignments (migrated from Version 1 - existing classes will remain intact)`;
      }

      if (confirm(`Valid backup found with ${countMsg}.\n\nImporting this backup will REPLACE corresponding data. Are you sure you want to proceed?`)) {
        if (result.courses) {
          saveStoredCourses(result.courses);
        }
        saveStoredAssignments(result.assignments);

        if (Array.isArray(result.classes)) {
          saveStoredClasses(result.classes);
        }

        if (Array.isArray(result.ignoredUIDs)) {
          saveIgnoredUIDs(result.ignoredUIDs);
        }

        renderApp();
        alert("Backup imported successfully!");
      }
    };
    reader.readAsText(file);
  });

  // Calendar Import dialog buttons
  const btnImportCal = document.getElementById("btn-import-calendar");
  if (btnImportCal) btnImportCal.addEventListener("click", openCalendarDialog);

  const btnScheduleImportCal = document.getElementById("btn-schedule-import-calendar");
  if (btnScheduleImportCal) btnScheduleImportCal.addEventListener("click", openCalendarDialog);

  const btnCoursesImportCal = document.getElementById("btn-courses-import-calendar");
  if (btnCoursesImportCal) btnCoursesImportCal.addEventListener("click", openCalendarDialog);

  // Calendar dialog close controls
  const calendarCloseBtn = document.getElementById("calendar-close-btn");
  if (calendarCloseBtn) calendarCloseBtn.addEventListener("click", closeCalendarDialog);

  const calendarDialogCloseBtn = document.getElementById("calendar-dialog-close-btn");
  if (calendarDialogCloseBtn) calendarDialogCloseBtn.addEventListener("click", closeCalendarDialog);

  // Safe backdrop click handling for calendar dialog
  const calDialogEl = document.getElementById("calendar-dialog");
  if (calDialogEl) {
    calDialogEl.addEventListener("mousedown", function (event) {
      isCalendarBackdropMouseDown = (event.target === calDialogEl);
    });
    calDialogEl.addEventListener("click", function (event) {
      if (isCalendarBackdropMouseDown && event.target === calDialogEl) {
        closeCalendarDialog();
      }
      isCalendarBackdropMouseDown = false;
    });
    calDialogEl.addEventListener("close", function () {
      closeCalendarDialog();
    });
  }

  // Calendar dialog inputs: file selection and text paste
  const calendarFileInput = document.getElementById("calendar-file-input");
  if (calendarFileInput) {
    calendarFileInput.addEventListener("change", function (event) {
      const file = event.target.files[0];
      if (!file) return;

      if (file.size > ICS_MAX_FILE_BYTES) {
        const mb = (file.size / (1024 * 1024)).toFixed(1);
        showCalendarError(`The selected file is too large (${mb} MB). Maximum allowed size is 2 MB.`);
        return;
      }

      const reader = new FileReader();
      reader.onload = function (e) {
        processCalendarText(e.target.result);
      };
      reader.onerror = function () {
        showCalendarError("Could not read the selected calendar file.");
      };
      reader.readAsText(file);
    });
  }

  const calendarPasteTextarea = document.getElementById("calendar-paste-textarea");
  if (calendarPasteTextarea) {
    calendarPasteTextarea.addEventListener("input", function () {
      processCalendarText(calendarPasteTextarea.value);
    });
  }

  // Initialize calendar controls (Prev, Next, Today)
  if (typeof window.initCalendarControls === "function") {
    window.initCalendarControls();
  }

  // Initialize schedule controls (Class dialog controls)
  if (typeof window.initScheduleControls === "function") {
    window.initScheduleControls();
  }

  // Planner Select Mode and Bulk Actions
  const btnSelectMode = document.getElementById("btn-select-mode");
  if (btnSelectMode) {
    btnSelectMode.addEventListener("click", function () {
      setSelectMode(!isSelectMode);
    });
  }

  const btnSelectAllView = document.getElementById("btn-select-all-view");
  if (btnSelectAllView) {
    btnSelectAllView.addEventListener("click", function () {
      currentFilteredAssignments.forEach(item => selectedAssignmentIds.add(item.id));
      renderApp();
    });
  }

  const btnSelectClear = document.getElementById("btn-select-clear");
  if (btnSelectClear) {
    btnSelectClear.addEventListener("click", function () {
      selectedAssignmentIds.clear();
      renderApp();
    });
  }

  const btnDeleteSelected = document.getElementById("btn-delete-selected");
  if (btnDeleteSelected) {
    btnDeleteSelected.addEventListener("click", function () {
      openBulkDeleteConfirm();
    });
  }

  // Select Mode Bulk Archive
  const btnArchiveSelected = document.getElementById("btn-archive-selected");
  if (btnArchiveSelected) {
    btnArchiveSelected.addEventListener("click", function () {
      const idsToArchive = Array.from(selectedAssignmentIds);
      if (idsToArchive.length === 0) return;
      const isReduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      idsToArchive.forEach(id => {
        const el = document.getElementById(`card-${id}`);
        if (el) el.classList.add("card-anim-archive");
      });
      setTimeout(() => {
        const archived = bulkArchiveAssignments(idsToArchive);
        selectedAssignmentIds.clear();
        setSelectMode(false);
        renderApp();
        showUndoToast(archived.length, "archive", archived);
      }, isReduced ? 0 : 200);
    });
  }

  // Archive Completed assignments in view
  const btnArchiveCompleted = document.getElementById("btn-archive-completed");
  if (btnArchiveCompleted) {
    btnArchiveCompleted.addEventListener("click", function () {
      const isReduced = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const completedCards = document.querySelectorAll(".assignment-card.is-planned");
      completedCards.forEach(c => c.classList.add("card-anim-archive"));
      setTimeout(() => {
        const selectedCourse = document.getElementById("course-filter").value;
        const archived = archiveCompletedAssignments(selectedCourse);
        if (archived.length > 0) {
          renderApp();
          showUndoToast(archived.length, "archive", archived);
        }
      }, isReduced ? 0 : 200);
    });
  }

  const btnSelectDone = document.getElementById("btn-select-done");
  if (btnSelectDone) {
    btnSelectDone.addEventListener("click", function () {
      setSelectMode(false);
    });
  }

  const btnUndoDelete = document.getElementById("btn-undo-delete");
  if (btnUndoDelete) {
    btnUndoDelete.addEventListener("click", function () {
      handleUndoDelete();
    });
  }

  // Bulk Delete Confirmation Dialog Controls
  const bulkDeleteDialog = document.getElementById("bulk-delete-dialog");
  const bulkDeleteCancelBtn = document.getElementById("bulk-delete-cancel-btn");
  const bulkDeleteCloseBtn = document.getElementById("bulk-delete-close-btn");
  const bulkDeleteConfirmBtn = document.getElementById("bulk-delete-confirm-btn");

  if (bulkDeleteCancelBtn) bulkDeleteCancelBtn.addEventListener("click", closeBulkDeleteConfirm);
  if (bulkDeleteCloseBtn) bulkDeleteCloseBtn.addEventListener("click", closeBulkDeleteConfirm);
  if (bulkDeleteConfirmBtn) bulkDeleteConfirmBtn.addEventListener("click", handleBulkDeleteExecute);

  if (bulkDeleteDialog) {
    bulkDeleteDialog.addEventListener("mousedown", function (event) {
      isBulkDeleteBackdropMouseDown = (event.target === bulkDeleteDialog);
    });
    bulkDeleteDialog.addEventListener("click", function (event) {
      if (isBulkDeleteBackdropMouseDown && event.target === bulkDeleteDialog) {
        closeBulkDeleteConfirm();
      }
      isBulkDeleteBackdropMouseDown = false;
    });
    bulkDeleteDialog.addEventListener("close", function () {
      if (lastBulkDeleteFocusedElement && typeof lastBulkDeleteFocusedElement.focus === "function") {
        lastBulkDeleteFocusedElement.focus();
      }
    });
  }

  // First initial render
  if (window.PopuliMotion && typeof window.PopuliMotion.init === "function") {
    try {
      window.PopuliMotion.init();
    } catch (motionErr) {
      console.error("Failed to initialize PopuliMotion:", motionErr);
    }
  }
  renderApp();

  // Safely initialize Essentials (signed-out warning banner & runtime error safety buffer)
  if (window.PopuliEssentials && typeof window.PopuliEssentials.init === "function") {
    try {
      window.PopuliEssentials.init();
    } catch (essErr) {
      console.error("Failed to initialize PopuliEssentials:", essErr);
    }
  }

  // Safely initialize Issue Reporter dialog & footer trigger
  if (window.PopuliReport && typeof window.PopuliReport.init === "function") {
    try {
      window.PopuliReport.init();
    } catch (repErr) {
      console.error("Failed to initialize PopuliReport:", repErr);
    }
  }

  // Safely initialize Guide tab & Import Guide modal
  if (window.PopuliGuide && typeof window.PopuliGuide.init === "function") {
    try {
      window.PopuliGuide.init();
    } catch (guideErr) {
      console.error("Failed to initialize PopuliGuide:", guideErr);
    }
  }

  // Safely initialize Welcome popup (auto-shows at most once per day after data/auth check)
  if (window.PopuliWelcome && typeof window.PopuliWelcome.init === "function") {
    try {
      window.PopuliWelcome.init();
    } catch (welcomeErr) {
      console.error("Failed to initialize PopuliWelcome:", welcomeErr);
    }
  }

  // Load version string from version.json (no-store) with friendly dev build fallback
  loadAppVersion();
});

let currentAppVersionLabel = "Version dev build";

function updateAppVersionDisplay() {
  const footerEl = document.getElementById("app-version-footer");
  const guideEl = document.getElementById("guide-version-about");
  if (footerEl) footerEl.textContent = currentAppVersionLabel;
  if (guideEl) guideEl.textContent = `About: ${currentAppVersionLabel}`;
}
window.updateAppVersionDisplay = updateAppVersionDisplay;
window.getAppVersionLabel = function () {
  return currentAppVersionLabel;
};

async function loadAppVersion() {
  updateAppVersionDisplay();
  if (typeof window === "undefined" || !window.location || window.location.protocol === "file:") {
    return;
  }
  try {
    const res = await fetch("./version.json", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (data && (data.shortCommit || data.commit)) {
      const shortHash = data.shortCommit || String(data.commit).slice(0, 7);
      const dateStr = data.date || "";
      currentAppVersionLabel = dateStr ? `Version ${shortHash} \u00b7 ${dateStr}` : `Version ${shortHash}`;
      updateAppVersionDisplay();
    }
  } catch (e) {
    // Keep dev build fallback silently
  }
}

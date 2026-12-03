import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { Select } from 'glisse';
import { renderFilterSegments } from './admin-segments.js';
import { setupPublicChrome } from './chrome.js';
import { openContextMenu, menuTrigger } from './context-menu.js';
import { menuIcons } from './menu-icons.js';
import { adminSubscriptionKeys, createAdminSubscriptions } from './admin-data-subscriptions.js';
import { createAdminCounts } from './admin-counts.js';
import { resolveProjectInvestigator, localizedInvestigatorName } from './project-investigator.js';
import { normalizePatent, sortPatents, filterPatents, patentText, patentStatusLabel, validatePatent } from './patents.js';
import { resolvePatentInventors, buildPatentInventorFields } from './patent-inventors.js';
import { resolvePatentCountry, patentCountryOptions, patentCountryFields } from './patent-countries.js';
import { FALLBACK_MEMBERS, FALLBACK_PROJECTS, FALLBACK_PUBLICATIONS, FALLBACK_BOARD_POSTS } from './data.js?v=80';
import {
  escapeHTML,
  getInitials,
  normalizeMember,
  normalizeProject,
  normalizePublication,
  normalizeBoardPost,
  sortMembers,
  sortProjects,
  sortPublications,
  sortBoardPosts,
  memberStatusLabel,
  memberCourseLabel,
  memberTrackLabel,
  memberGroupLabel,
  projectStatusLabel,
  rootAsset,
  formatEnglishName,
  mergeMembers,
  mergeProjects,
  mergePublications,
  mergeBoardPosts,
  memberSemanticKey,
  projectSemanticKey,
  publicationSemanticKey,
  boardSemanticKey,
  memberYearLabel,
  publicationIndexingLabel,
  publicationYearMonthLabel,
  normalizeProjectPeriod,
  groupBy,
  isActiveItem,
  setupAdaptiveGlass,
  setSpatialOrigin
} from './utils.js?v=111';
import {
  auth,
  hasFirebaseConfig,
  isLocalDevMode,
  isLocalAdminPreview,
  COLLECTIONS,
  resolveRedirectResult,
  watchAdminState,
  signInAdminWithGoogle,
  signOutAdmin,
  listenCollection,
  fetchCollection,
  fetchCollectionCount,
  watchCollectionWrites,
  saveDocument,
  deleteDocumentById,
  uploadMemberPhoto,
  uploadProjectFigure,
  uploadBoardImage,
  deleteStoragePath
} from './firebase.js?v=80';

const useLiveAdminData = hasFirebaseConfig && !isLocalDevMode;
const localSnapshots = (isLocalDevMode && window.GEH_LOCAL_SNAPSHOTS) || {};
const ADMIN_COLLECTIONS = [
  { key: 'members', name: COLLECTIONS.members, label: '멤버', list: 'memberList', pagination: 'memberPagination', summary: 'summaryMembers' },
  { key: 'projects', name: COLLECTIONS.projects, label: '과제', list: 'projectList', pagination: 'projectPagination', summary: 'summaryProjects' },
  { key: 'publications', name: COLLECTIONS.publications, label: '논문', list: 'publicationList', pagination: 'publicationPagination', summary: 'summaryPublications' },
  { key: 'patents', name: COLLECTIONS.patents, label: '특허', list: 'patentList', pagination: 'patentPagination', summary: 'summaryPatents' },
  { key: 'board', name: COLLECTIONS.board, label: '게시판', list: 'boardList', pagination: 'boardPagination', summary: 'summaryBoard' },
  { key: 'trash', name: COLLECTIONS.trash, label: '휴지통', list: 'trashList', pagination: 'trashPagination', summary: 'summaryTrash' }
];
const state = {
  user: null,
  members: useLiveAdminData ? [] : sortMembers(localSnapshots.members || FALLBACK_MEMBERS),
  projects: useLiveAdminData ? [] : sortProjects(FALLBACK_PROJECTS),
  publications: useLiveAdminData ? [] : sortPublications(localSnapshots.publications || FALLBACK_PUBLICATIONS),
  board: useLiveAdminData ? [] : sortBoardPosts(FALLBACK_BOARD_POSTS),
  trash: [],
  patents: [],
  editingPatent: null,
  patentInventorDraft: null,
  patentInventorQuery: '',
  patentFilter: 'all',
  patentQuery: '',
  patentPage: 1,
  editingMember: null,
  editingProject: null,
  editingPublication: null,
  editingBoard: null,
  pendingMemberFile: null,
  pendingMemberPreview: '',
  memberPhotoRemoved: false,
  pendingProjectFile: null,
  pendingProjectPreview: '',
  pendingBoardFiles: [],
  pendingBoardPreviews: [],
  boardImageRemoved: false,
  seeded: false,
  collectionReads: new Map(),
  authGeneration: 0,
  authResolved: false,
  activeTab: 'members',
  memberFilter: 'all',
  openEditorKind: '',
  projectFilter: 'all',
  publicationFilter: 'all',
  boardFilter: 'all',
  trashFilter: 'all',
  memberPage: 1,
  projectPage: 1,
  publicationPage: 1,
  boardPage: 1,
  trashPage: 1,
  pageSize: 10,
  memberQuery: '',
  projectQuery: '',
  publicationQuery: '',
  boardQuery: '',
  trashQuery: '',
  memberPublicationQuery: '',
  publicationMemberQuery: '',
  memberEditorTab: 'basic',
  editorReturnFocus: null,
  dialogReturnFocus: null,
  dirtyForms: new Set()
};

const qs = (selector) => document.querySelector(selector);
const qsa = (selector) => Array.from(document.querySelectorAll(selector));
const root = document.body.dataset.root || '.';
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function visibleFocusable(container) {
  return Array.from(container?.querySelectorAll(focusableSelector) || [])
    .filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true' && element.getClientRects().length > 0);
}

function trapFocus(event, container) {
  if (event.key !== 'Tab' || !container) return;
  const focusable = visibleFocusable(container);
  if (!focusable.length) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function markFormClean(form) {
  if (!form) return;
  state.dirtyForms.delete(form.id);
  form.dataset.dirty = 'false';
}

function markFormDirty(form) {
  if (!form || form.dataset.busy === 'true') return;
  state.dirtyForms.add(form.id);
  form.dataset.dirty = 'true';
}

function isFormDirty(kind) {
  return state.dirtyForms.has(`${kind}-form`);
}

function setFormBusy(form, busy, busyLabel = '저장 중…') {
  if (!form) return;
  form.dataset.busy = String(busy);
  form.setAttribute('aria-busy', String(busy));
  const submit = form.querySelector('[type="submit"]');
  if (!submit) return;
  if (busy) {
    submit.dataset.label = submit.textContent;
    submit.textContent = busyLabel;
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
  } else {
    submit.textContent = submit.dataset.label || '저장';
    submit.disabled = false;
    submit.removeAttribute('aria-busy');
  }
}

function withAdminTimeout(promise, ms = 45000, message = '작업 시간이 초과되었습니다.') {
  let timer = null;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = window.setTimeout(() => reject(new Error(message)), ms);
    })
  ]).finally(() => {
    if (timer) window.clearTimeout(timer);
  });
}

function firestoreDocumentApproxSize(payload = {}) {
  try {
    return new TextEncoder().encode(JSON.stringify(payload)).length;
  } catch {
    return JSON.stringify(payload).length;
  }
}


const elements = {
  authLoading: qs('#auth-loading'),
  loginView: qs('#login-view'),
  dashboardView: qs('#dashboard-view'),
  googleLoginButton: qs('#google-login-button'),
  loginShortcutButton: qs('#login-shortcut-button'),
  logoutButton: qs('#logout-button'),
  currentUser: qs('#current-user-label'),
  authNotice: qs('#auth-notice'),
  tabButtons: qsa('[data-admin-tab]'),
  panels: qsa('[data-panel]'),
  memberForm: qs('#member-form'),
  memberList: qs('#member-list'),
  memberTitle: qs('#member-form-title'),
  memberEditorCard: qs('#member-editor-card'),
  memberEditorTabs: qsa('[data-member-editor-tab]'),
  memberEditorPanels: qsa('[data-member-editor-panel]'),
  memberAddButton: qs('#member-add-button'),
  memberPagination: qs('#member-pagination'),
  memberPhotoInput: qs('#member-photo-input'),
  memberPhotoPreview: qs('#member-photo-preview'),
  memberPhotoRemove: qs('#member-photo-remove'),
  memberPhotoFileName: qs('#member-photo-file-name'),
  memberCourseScheduleWrap: qs('#member-course-schedule-wrap'),
  memberCourseScheduleList: qs('#member-course-schedule-list'),
  memberCourseScheduleAdd: qs('#member-course-schedule-add'),
  memberCoursesNoteField: qs('#member-courses-note-field'),
  memberRelatedProjectsField: qs('#member-related-projects-field'),
  memberExperienceList: qs('#member-experience-list'),
  memberExperienceAdd: qs('#member-experience-add'),
  memberFilterTabs: qs('#member-filter-tabs'),
  memberSearchInput: qs('#member-search'),
  memberProjectPicker: qs('#member-project-picker'),
  memberProjectPickerLabel: qs('#member-project-picker-label'),
  projectForm: qs('#project-form'),
  projectList: qs('#project-list'),
  projectTitle: qs('#project-form-title'),
  projectEditorCard: qs('#project-editor-card'),
  projectAddButton: qs('#project-add-button'),
  projectPagination: qs('#project-pagination'),
  projectFilterTabs: qs('#project-filter-tabs'),
  projectSearchInput: qs('#project-search'),
  projectFigureInput: qs('#project-figure-input'),
  projectFigurePreview: qs('#project-figure-preview'),
  projectFigureRemove: qs('#project-figure-remove'),
  projectPrincipalInvestigator: qs('#project-principal-investigator'),
  patentForm: qs('#patent-form'),
  patentInventorPicker: qs('#patent-inventor-picker'),
  patentInventorPreview: qs('#patent-inventor-preview'),
  patentInventorOrder: qs('#patent-inventor-order'),
  patentExternalAdd: qs('#patent-external-add'),
  patentExternalCancel: qs('#patent-external-cancel'),
  patentExternalStatus: qs('#patent-external-status'),
  patentList: qs('#patent-list'),
  patentTitle: qs('#patent-form-title'),
  patentEditorCard: qs('#patent-editor-card'),
  patentAddButton: qs('#patent-add-button'),
  patentFilterTabs: qs('#patent-filter-tabs'),
  patentSearchInput: qs('#patent-search-admin'),
  patentPagination: qs('#patent-pagination'),
  summaryPatents: qs('#summary-patents'),
  publicationForm: qs('#publication-form'),
  publicationList: qs('#publication-list'),
  publicationTitle: qs('#publication-form-title'),
  publicationEditorCard: qs('#publication-editor-card'),
  publicationAddButton: qs('#publication-add-button'),
  publicationPagination: qs('#publication-pagination'),
  publicationYearControl: qs('#publication-year-control'),
  publicationSearchInput: qs('#publication-search-admin'),
  publicationMemberPicker: qs('#publication-member-picker'),
  boardForm: qs('#board-form'),
  boardList: qs('#board-list'),
  boardTitle: qs('#board-form-title'),
  boardEditorCard: qs('#board-editor-card'),
  boardAddButton: qs('#board-add-button'),
  boardPagination: qs('#board-pagination'),
  boardFilterTabs: qs('#board-filter-tabs'),
  boardSearchInput: qs('#board-search'),
  boardImageInput: qs('#board-image-input'),
  boardImagePreview: qs('#board-image-preview'),
  boardImageRemove: qs('#board-image-remove'),
  boardImageFileName: qs('#board-image-file-name'),
  trashList: qs('#trash-list'),
  trashPagination: qs('#trash-pagination'),
  trashFilterTabs: qs('#trash-filter-tabs'),
  trashSearchInput: qs('#trash-search'),
  summaryMembers: qs('#summary-members'),
  summaryProjects: qs('#summary-projects'),
  summaryPublications: qs('#summary-publications'),
  summaryBoard: qs('#summary-board'),
  summaryTrash: qs('#summary-trash'),
  dialog: qs('#admin-dialog'),
  dialogTitle: qs('#admin-dialog-title'),
  dialogMessage: qs('#admin-dialog-message'),
  dialogInputWrap: qs('#admin-dialog-input-wrap'),
  dialogInputLabel: qs('#admin-dialog-input-label'),
  dialogInput: qs('#admin-dialog-input'),
  dialogCancel: qs('#admin-dialog-cancel'),
  dialogConfirm: qs('#admin-dialog-confirm')
};

function setTopbarAuthState(isAuthenticated, _email = '') {
  const sessionBar = qs('.admin-session-bar');
  if (sessionBar) sessionBar.hidden = !isAuthenticated;
  if (elements.currentUser) {
    elements.currentUser.innerHTML = isLocalAdminPreview ? '<i class="ph ph-eye" aria-hidden="true"></i><span>미리보기</span>' : isAuthenticated
      ? '<i class="ph ph-shield-check" aria-hidden="true"></i><span>관리자로 로그인</span>'
      : '<i class="ph ph-lock-key" aria-hidden="true"></i><span>로그인 필요</span>';
    elements.currentUser.setAttribute('aria-label', isLocalAdminPreview ? '로컬 관리자 화면 미리보기' : isAuthenticated ? '관리자로 로그인됨' : '관리자 로그인 필요');
    elements.currentUser.classList.toggle('is-authenticated', Boolean(isAuthenticated));
  }
  if (elements.loginShortcutButton) {
    elements.loginShortcutButton.hidden = Boolean(isAuthenticated);
    elements.loginShortcutButton.style.display = isAuthenticated ? 'none' : 'inline-flex';
    elements.loginShortcutButton.setAttribute('aria-hidden', String(Boolean(isAuthenticated)));
  }
  if (elements.logoutButton) {
    elements.logoutButton.hidden = !isAuthenticated || isLocalAdminPreview;
    elements.logoutButton.style.display = isAuthenticated && !isLocalAdminPreview ? 'inline-flex' : 'none';
    elements.logoutButton.setAttribute('aria-hidden', String(!isAuthenticated || isLocalAdminPreview));
  }
}

function syncMemberNameField() {
  const form = elements.memberForm;
  if (!form) return;
  const nameKr = String(form.elements.namedItem('nameKr')?.value || '').trim();
  const nameEn = formatEnglishName(String(form.elements.namedItem('nameEn')?.value || '').trim());
  if (!state.editingMember) return;
  state.editingMember = {
    ...state.editingMember,
    nameKr: nameKr || state.editingMember.nameKr || '',
    nameEn: nameEn || state.editingMember.nameEn || '',
    name: nameKr || nameEn || state.editingMember.name || ''
  };
}

function setFormValue(form, fieldName, value) {
  const field = form?.elements?.namedItem(fieldName);
  if (field) field.value = value ?? '';
}


function updateFileInputLabel(input, labelElement, emptyText = '선택된 파일 없음') {
  if (!labelElement) return;
  const [file] = input?.files || [];
  labelElement.textContent = file?.name || emptyText;
}

function normalizeDoiInput(value = '') {
  const text = String(value || '').trim();
  if (!text) return '';
  const withoutLabel = text.replace(/^doi\s*:\s*/i, '').trim();
  const doiMatch = withoutLabel.match(/^https?:\/\/(?:dx\.)?doi\.org\/(.+)$/i);
  if (doiMatch?.[1]) return doiMatch[1].trim();
  return withoutLabel;
}

function memberDisplayName(member = {}, locale = 'kr') {
  if (locale === 'en') return firstFilledValue(formatEnglishName(member.nameEn), formatEnglishName(member.name), member.nameKr);
  return firstFilledValue(member.nameKr, formatEnglishName(member.name), formatEnglishName(member.nameEn));
}

function normalizeLookupKey(value = '') {
  return String(value || '').trim().toLowerCase().replace(/[^a-z0-9가-힣]+/g, '');
}


function normalizeSearchText(value = '') {
  return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function matchesSearch(query = '', ...values) {
  const keyword = normalizeSearchText(query);
  if (!keyword) return true;
  return values.some((value) => normalizeSearchText(value).includes(keyword));
}

function memberProjectPickerTitle(group = '', course = '') {
  const isParticipant = group === 'graduateStudent' || group === 'studentResearcher' || ['phd', 'ms', 'undergrad'].includes(course);
  return isParticipant ? '참여 과제 연결' : '관련 과제 연결';
}

function memberProjectSectionVisible(group = '', course = '', status = '') {
  return !(status === 'alumni' || group === 'alumni' || course === 'alumni');
}

const MEMBER_COURSE_OPTIONS = {
  pi: ['professor'],
  researchProfessor: ['postdoc'],
  graduateStudent: ['phd', 'ms'],
  studentResearcher: ['undergrad'],
  alumni: ['phd', 'ms']
};

function memberCourseOptionLabel(value = '', group = '') {
  const isAlumni = group === 'alumni';
  const labels = {
    professor: '교수',
    postdoc: '박사후연구원',
    phd: isAlumni ? '박사과정 졸업' : '박사과정',
    ms: isAlumni ? '석사과정 졸업' : '석사과정',
    undergrad: '학부연구생',
    alumni: '졸업생'
  };
  return labels[value] || value;
}

function syncMemberCourseAndStatus(form) {
  if (!form) return;
  const groupSelect = form.elements.namedItem('group');
  const courseSelect = form.elements.namedItem('course');
  const trackSelect = form.elements.namedItem('track');
  const statusSelect = form.elements.namedItem('status');
  const group = String(groupSelect?.value || '').trim();
  const allowed = MEMBER_COURSE_OPTIONS[group] || MEMBER_COURSE_OPTIONS.graduateStudent;
  if (courseSelect) {
    Array.from(courseSelect.options).forEach((option) => {
      const enabled = allowed.includes(option.value);
      option.hidden = !enabled;
      option.disabled = !enabled;
      option.textContent = memberCourseOptionLabel(option.value, group);
    });
    if (!allowed.includes(courseSelect.value)) {
      courseSelect.value = group === 'alumni' ? 'ms' : (allowed[0] || 'ms');
    }
    const courseField = courseSelect.closest?.('.field');
    const courseLabel = courseField?.querySelector('span');
    if (courseLabel) courseLabel.textContent = group === 'alumni' ? '졸업 과정' : '과정 / 직위';
  }
  if (trackSelect) {
    const trackField = trackSelect.closest?.('.field');
    if (trackField) trackField.hidden = false;
  }
  const isAlumniGroup = group === 'alumni';
  if (statusSelect) {
    if (isAlumniGroup) statusSelect.value = 'alumni';
    else if (statusSelect.value === 'alumni') statusSelect.value = 'enrolled';
    const statusField = statusSelect.closest?.('.field');
    if (statusField) statusField.hidden = isAlumniGroup;
  }
}

function memberProjectSearchValues(member = {}) {
  return [
    member.nameKr,
    member.nameEn,
    member.name,
    member.email,
    localizedMemberText(member, 'currentPosition', 'kr'),
    localizedMemberText(member, 'currentPosition', 'en'),
    localizedMemberText(member, 'bio', 'kr'),
    localizedMemberText(member, 'bio', 'en')
  ];
}

function projectSearchValues(project = {}) {
  return [
    localizedProjectTitle(project, 'kr'),
    localizedProjectTitle(project, 'en'),
    localizedProjectDescription(project, 'kr'),
    localizedProjectDescription(project, 'en'),
    projectInvestigatorDisplay(project, 'kr'),
    projectInvestigatorDisplay(project, 'en'),
    (Array.isArray(project.tagsKr) ? project.tagsKr : []).join(' '),
    (Array.isArray(project.tagsEn) ? project.tagsEn : []).join(' '),
    (Array.isArray(project.tags) ? project.tags : []).join(' ')
  ];
}

function publicationSearchValues(item = {}) {
  return [item.title, item.authors, item.journal, item.year, item.month, item.doi, item.abstract];
}

function boardSearchValues(item = {}) {
  return [item.title, item.description, item.linkUrl, item.youtubeUrl, item.category, item.date];
}

function trashSearchValues(item = {}) {
  return [item.title, item.originalId, item.kind, item.collectionName, item.deletedAt];
}

function adminMemberGridClass(count = 0) {
  if (count <= 1) return 'admin-member-grid admin-member-grid--1';
  if (count === 2) return 'admin-member-grid admin-member-grid--2';
  return 'admin-member-grid admin-member-grid--3';
}

function adminMemberSection(title, items = []) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return adminSection(title, emptyAdmin('없음'));
  return `<section class="admin-list-section"><h3>${escapeHTML(title)}</h3><div class="${adminMemberGridClass(list.length)}">${list.map(memberItemMarkup).join('')}</div></section>`;
}

function collectMemberProjectLinks() {
  if (!elements.memberProjectPicker) return [];
  const existing = state.editingMember?.projectLinks || [];
  if (elements.memberProjectPicker.dataset.ready !== 'true') return structuredClone(existing);
  const links = qsa('#member-project-picker input[data-project-id]:checked').map((input) => {
    const project = state.projects.find((item) => item.id === input.dataset.projectId);
    if (!project) return null;
    return {
      projectId: project.id,
      title: localizedProjectTitle(project, 'kr') || localizedProjectTitle(project, 'en'),
      titleKr: localizedProjectTitle(project, 'kr') || '',
      titleEn: localizedProjectTitle(project, 'en') || '',
      period: project.period || '',
      status: project.status || 'ongoing'
    };
  }).filter(Boolean);
  const offeredIds = new Set(qsa('#member-project-picker input[data-project-id]').map((input) => input.dataset.projectId));
  return [...links, ...existing.filter((link) => !offeredIds.has(String(link.projectId || link.id || '')))];
}

function memberProjectLinksSummary(items = []) {
  return (Array.isArray(items) ? items : [])
    .map((item) => firstFilledValue(item.titleKr, item.titleEn, item.title))
    .filter(Boolean)
    .join('\n');
}

function renderMemberProjectPicker(selected = []) {
  const container = elements.memberProjectPicker;
  if (!container) return;
  if (renderPickerReadState(container, 'projects')) return;
  const selectedIds = new Set((Array.isArray(selected) ? selected : []).map((entry) => String(entry?.projectId || entry?.id || '')));
  const items = state.projects.filter((project) => project.status === 'ongoing');
  if (!items.length) {
    container.innerHTML = `<p class="muted">현재 진행 중인 과제가 없습니다. 과제 관리에서 먼저 과제를 등록해주세요.</p>`;
    return;
  }
  container.innerHTML = items.map((project) => {
    const title = localizedProjectTitle(project, 'kr') || localizedProjectTitle(project, 'en');
    const period = normalizeProjectPeriod(project.period || '');
    const investigator = projectInvestigatorDisplay(project, 'kr');
    const checked = selectedIds.has(String(project.id));
    return `<label class="project-option"><input type="checkbox" data-project-id="${escapeHTML(project.id)}" ${checked ? 'checked' : ''}><span class="project-option__text"><strong>${escapeHTML(title)}</strong>${period ? `<small>${escapeHTML(period)}</small>` : ''}${investigator ? `<small>${escapeHTML(investigator)}</small>` : ''}</span></label>`;
  }).join('');
}


function findMemberByAnyName(value = '') {
  const target = normalizeLookupKey(value);
  if (!target) return null;
  return state.members.find((member) => {
    return [member.id, member.nameKr, member.nameEn, member.name].some((candidate) => normalizeLookupKey(candidate) === target);
  }) || null;
}

function resolveProjectInvestigatorMember(project = {}) {
  return resolveProjectInvestigator(project, state.members);
}

function projectInvestigatorDisplay(project = {}, locale = 'kr') {
  return localizedInvestigatorName(project, state.members, locale);
}

function localizedMemberText(member = {}, key, locale = 'kr') {
  const primary = locale === 'en' ? `${key}En` : `${key}Kr`;
  const secondary = locale === 'en' ? `${key}Kr` : `${key}En`;
  return firstFilledValue(member[primary], member[key], member[secondary]);
}

function experienceDetail(entry = {}, locale = 'kr') {
  return locale === 'en'
    ? firstFilledValue(entry.detailEn, entry.detail, entry.detailKr)
    : firstFilledValue(entry.detailKr, entry.detail, entry.detailEn);
}

function activeItems(items = []) {
  return (Array.isArray(items) ? items : []).filter(isActiveItem);
}

function experienceRowTemplate(entry = {}, index = 0) {
  const detailKr = firstFilledValue(entry.detailKr, entry.detail);
  const detailEn = firstFilledValue(entry.detailEn, entry.detail);
  return `
    <article class="experience-row" data-experience-row="${index}">
      <label class="field field--compact"><span>연도</span><input data-experience-field="period" type="text" value="${escapeHTML(entry.period || '')}" placeholder="2006–2008"></label>
      <label class="field field--compact experience-row__detail"><span>경력 (한국어) · 직위 | 소속</span><input data-experience-field="detailKr" type="text" value="${escapeHTML(detailKr || '')}" placeholder="박사후연구원 | 도쿄대학교"></label>
      <label class="field field--compact experience-row__detail"><span>Experience (English) · Position | Affiliation</span><input data-experience-field="detailEn" type="text" value="${escapeHTML(detailEn || '')}" placeholder="Postdoctoral Fellow | University of Tokyo"></label>
      <div class="experience-row__actions">
        <button type="button" class="small-button experience-row__move" data-experience-move="up" aria-label="${index + 1}번째 경력 위로" title="위로"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5m-6 6 6-6 6 6"/></svg></button>
        <button type="button" class="small-button experience-row__move" data-experience-move="down" aria-label="${index + 1}번째 경력 아래로" title="아래로"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14m-6-6 6 6 6-6"/></svg></button>
        <button type="button" class="small-button is-danger" data-experience-remove aria-label="${index + 1}번째 경력 삭제">삭제</button>
      </div>
    </article>
  `;
}

function renderMemberExperienceRows(entries = []) {
  if (!elements.memberExperienceList) return;
  const rows = Array.isArray(entries) && entries.length ? entries : [{ period: '', detail: '' }];
  elements.memberExperienceList.innerHTML = rows.map((entry, index) => experienceRowTemplate(entry, index)).join('');
  updateMemberExperienceControls();
}

function updateMemberExperienceControls() {
  const rows = Array.from(elements.memberExperienceList?.querySelectorAll('.experience-row') || []);
  rows.forEach((row, index) => {
    row.dataset.experienceRow = String(index);
    for (const direction of ['up', 'down']) {
      const button = row.querySelector(`[data-experience-move="${direction}"]`);
      if (!button) continue;
      button.disabled = direction === 'up' ? index === 0 : index === rows.length - 1;
      button.setAttribute('aria-label', `${index + 1}번째 경력 ${direction === 'up' ? '위로' : '아래로'}`);
    }
    row.querySelector('[data-experience-remove]')?.setAttribute('aria-label', `${index + 1}번째 경력 삭제`);
  });
}

function onMemberExperienceAction(event) {
  const button = event.target?.closest('[data-experience-move], [data-experience-remove]');
  const list = elements.memberExperienceList;
  const row = button?.closest('.experience-row');
  if (!button || button.disabled || !row || !list?.contains(row)) return;
  if (button.hasAttribute('data-experience-remove')) {
    event.preventDefault();
    const neighbor = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    if (!list.children.length) renderMemberExperienceRows([]);
    else updateMemberExperienceControls();
    markFormDirty(elements.memberForm);
    (neighbor?.querySelector('[data-experience-remove]') || list.querySelector('[data-experience-field="period"]'))?.focus();
    return;
  }
  const direction = button.dataset.experienceMove;
  if (!['up', 'down'].includes(direction)) return;
  const neighbor = direction === 'up' ? row.previousElementSibling : row.nextElementSibling;
  if (!neighbor) return;
  event.preventDefault();
  // Move the inputs themselves so unsaved text and bilingual fields stay together.
  if (direction === 'up') list.insertBefore(row, neighbor);
  else list.insertBefore(neighbor, row);
  updateMemberExperienceControls();
  markFormDirty(elements.memberForm);
  const focusDirection = button.disabled ? (direction === 'up' ? 'down' : 'up') : direction;
  row.querySelector(`[data-experience-move="${focusDirection}"]`)?.focus();
}

function collectMemberExperienceEntries() {
  const list = elements.memberExperienceList;
  if (!list) return [];
  return Array.from(list.querySelectorAll('.experience-row')).map((row) => {
    const period = String(row.querySelector('[data-experience-field="period"]')?.value || '').trim();
    const detailKr = String(row.querySelector('[data-experience-field="detailKr"]')?.value || '').trim();
    const detailEn = String(row.querySelector('[data-experience-field="detailEn"]')?.value || '').trim();
    return { period, detailKr, detailEn, detail: firstFilledValue(detailKr, detailEn) };
  }).filter((entry) => entry.period || entry.detailKr || entry.detailEn || entry.detail);
}

function buildExperienceText(entries = [], locale = 'kr') {
  return (Array.isArray(entries) ? entries : []).map((entry) => {
    const period = String(entry?.period || '').trim();
    const detail = experienceDetail(entry, locale);
    if (period && detail) return `${period} | ${detail}`;
    return detail || period;
  }).filter(Boolean).join('\n');
}

function courseScheduleRowTemplate(entry = {}, index = 0) {
  const days = [
    ['월', '월'], ['화', '화'], ['수', '수'], ['목', '목'], ['금', '금']
  ];
  return `
    <article class="course-schedule-row" data-schedule-row="${index}">
      <label class="field field--compact"><span>요일</span><select data-schedule-field="day">${days.map(([value, label]) => `<option value="${escapeHTML(value)}" ${String(entry.day || '') === value ? 'selected' : ''}>${escapeHTML(label)}</option>`).join('')}</select></label>
      <label class="field field--compact"><span>시간</span><input data-schedule-field="time" type="text" value="${escapeHTML(entry.time || '')}" placeholder="09:00-10:15"></label>
      <label class="field field--compact"><span>강의명</span><input data-schedule-field="courseName" type="text" value="${escapeHTML(entry.courseName || '')}" placeholder="스마트농업개론"></label>
      <label class="field field--compact"><span>학점</span><input data-schedule-field="credits" type="text" value="${escapeHTML(entry.credits || '')}" placeholder="3"></label>
      <label class="field field--compact course-schedule-row__description"><span>강의 내용</span><input data-schedule-field="description" type="text" value="${escapeHTML(entry.description || '')}" placeholder="식물공장, 환경제어"></label>
      <div class="course-schedule-row__actions"><button type="button" class="small-button is-danger" data-schedule-remove>삭제</button></div>
    </article>
  `;
}

function renderMemberCourseSchedule(schedule = []) {
  if (!elements.memberCourseScheduleList) return;
  const rows = Array.isArray(schedule) && schedule.length ? schedule : [{ day: '월', time: '', courseName: '', credits: '', description: '' }];
  elements.memberCourseScheduleList.innerHTML = rows.map((entry, index) => courseScheduleRowTemplate(entry, index)).join('');
  elements.memberCourseScheduleList.querySelectorAll('[data-schedule-remove]').forEach((button) => {
    button.addEventListener('click', () => {
      markFormDirty(elements.memberForm);
      const row = button.closest('.course-schedule-row');
      row?.remove();
      if (!elements.memberCourseScheduleList?.children.length) renderMemberCourseSchedule([]);
    });
  });
}

function collectMemberCourseSchedule() {
  const list = elements.memberCourseScheduleList;
  if (!list) return [];
  return Array.from(list.querySelectorAll('.course-schedule-row')).map((row) => ({
    day: String(row.querySelector('[data-schedule-field="day"]')?.value || '').trim(),
    time: String(row.querySelector('[data-schedule-field="time"]')?.value || '').trim(),
    courseName: String(row.querySelector('[data-schedule-field="courseName"]')?.value || '').trim(),
    credits: String(row.querySelector('[data-schedule-field="credits"]')?.value || '').trim(),
    description: String(row.querySelector('[data-schedule-field="description"]')?.value || '').trim()
  })).filter((entry) => Object.values(entry).some((value) => String(value || '').trim()));
}

function numericYearSort(value) {
  return Number(String(value || '').match(/(?:19|20)\d{2}/)?.[0] || 0);
}

function adminErrorMessage(error, fallback, { collection = '해당 컬렉션', operation = 'write' } = {}) {
  if (error?.code === 'auth/unauthorized-domain') {
    const hostname = window.location.hostname || '현재 도메인';
    return `현재 도메인(${hostname})이 Firebase Authentication 허용 목록에 없습니다. Firebase Console > Authentication > Settings > Authorized domains에 ${hostname}을 추가해주세요.`;
  }
  if (error?.code === 'permission-denied' || /Missing or insufficient permissions/i.test(error?.message || '')) {
    return `${fallback} Firestore 보안 규칙의 ${collection} ${operation === 'read' ? '읽기' : '쓰기'} 권한과 관리자 로그인 계정을 확인해주세요.`;
  }
  return error?.message || fallback;
}


function editorElement(kind) {
  return {
    member: elements.memberEditorCard,
    project: elements.projectEditorCard,
    publication: elements.publicationEditorCard,
    patent: elements.patentEditorCard,
    board: elements.boardEditorCard
  }[kind] || null;
}

function setMemberEditorTab(tabKey = 'basic', options = {}) {
  const { focusTab = false, resetScroll = true } = options;
  const requested = String(tabKey || 'basic');
  const selectedButton = elements.memberEditorTabs.find((button) => button.dataset.memberEditorTab === requested)
    || elements.memberEditorTabs[0];
  if (!selectedButton) return;
  const selectedKey = selectedButton.dataset.memberEditorTab;
  state.memberEditorTab = selectedKey;
  elements.memberEditorTabs.forEach((button) => {
    const active = button === selectedButton;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
  });
  elements.memberEditorPanels.forEach((panel) => {
    const active = panel.dataset.memberEditorPanel === selectedKey;
    panel.hidden = !active;
    panel.classList.toggle('is-active', active);
  });
  if (resetScroll) {
    const scrollRegion = elements.memberEditorCard?.querySelector('.member-editor-panels');
    if (scrollRegion) scrollRegion.scrollTop = 0;
  }
  if (focusTab) selectedButton.focus({ preventScroll: true });
  if (state.openEditorKind === 'member') syncAdminSubscriptions();
}

function openEditor(kind) {
  const scrim = ensureEditorScrim();
  const target = editorElement(kind);
  if (!target) return;
  state.editorReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  state.openEditorKind = kind;
  if (kind === 'member') setMemberEditorTab('basic');
  syncAdminSubscriptions();
  window.clearTimeout(target._closeTimer);
  target.hidden = false;
  target.querySelector('.editor-scroll-view')?.scrollTo({ top: 0, behavior: 'instant' });
  target.classList.remove('is-open');
  scrim?.classList.add('is-open');
  document.body.classList.add('modal-open');
  setSpatialOrigin(target, state.editorReturnFocus);
  requestAnimationFrame(() => {
    target.classList.add('is-open');
    const firstField = target.querySelector('input:not([type="hidden"]), select, textarea, button');
    (firstField || target).focus({ preventScroll: true });
  });
}

function closeEditor(kind) {
  const target = editorElement(kind);
  if (!target) return;
  target.classList.remove('is-open');
  document.querySelector('.admin-editor-scrim')?.classList.remove('is-open');
  if (state.openEditorKind === kind) state.openEditorKind = '';
  syncAdminSubscriptions();
  const returnFocus = state.editorReturnFocus;
  state.editorReturnFocus = null;
  window.clearTimeout(target._closeTimer);
  target._closeTimer = window.setTimeout(() => {
    if (target.classList.contains('is-open')) return;
    target.hidden = true;
    if (!state.openEditorKind && elements.dialog?.hidden !== false) document.body.classList.remove('modal-open');
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  }, reducedMotion.matches ? 0 : 160);
}

async function requestCloseEditor(kind) {
  if (!kind) return;
  if (isFormDirty(kind)) {
    const discard = await openDialog({
      title: '저장되지 않은 변경사항',
      message: '변경사항을 저장하지 않고 편집 창을 닫을까요?',
      type: 'confirm',
      destructive: true,
      confirmText: '변경사항 버리기',
      cancelText: '계속 편집'
    });
    if (!discard) return;
    markFormClean(qs(`#${kind}-form`));
  }
  closeEditor(kind);
}

function paginateItems(items = [], page = 1) {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / state.pageSize));
  const current = Math.min(Math.max(1, page), pages);
  const start = (current - 1) * state.pageSize;
  return { items: items.slice(start, start + state.pageSize), page: current, pages, total };
}

function paginationMarkup(kind, page, pages) {
  if (pages <= 1) return '';
  const nums = Array.from({ length: pages }, (_, index) => index + 1).map((num) =>
    `<button type="button" class="small-button${num === page ? ' is-active' : ''}" data-page-kind="${escapeHTML(kind)}" data-page="${num}">${num}</button>`
  ).join('');
  return `<div class="pagination-shell"><button type="button" class="small-button" data-page-kind="${escapeHTML(kind)}" data-page="${Math.max(1, page - 1)}" ${page === 1 ? 'disabled' : ''}>이전</button>${nums}<button type="button" class="small-button" data-page-kind="${escapeHTML(kind)}" data-page="${Math.min(pages, page + 1)}" ${page === pages ? 'disabled' : ''}>다음</button></div>`;
}

function bindPagination(container, key) {
  container?.querySelectorAll('[data-page-kind]').forEach((button) => {
    button.addEventListener('click', () => {
      state[key] = Number(button.dataset.page || 1);
      renderAllLists();
    });
  });
}

function localizedProjectTitle(project, locale = 'kr') {
  return locale === 'en'
    ? (project.titleEn || project.title || project.titleKr || '')
    : (project.titleKr || project.title || project.titleEn || '');
}

function localizedProjectDescription(project, locale = 'kr') {
  return locale === 'en'
    ? (project.descriptionEn || project.description || project.descriptionKr || '')
    : (project.descriptionKr || project.description || project.descriptionEn || '');
}

function localizedProjectTags(project, locale = 'kr') {
  const arr = locale === 'en'
    ? ((project.tagsEn && project.tagsEn.length) ? project.tagsEn : project.tags)
    : ((project.tagsKr && project.tagsKr.length) ? project.tagsKr : project.tags);
  return Array.isArray(arr) ? arr : [];
}

function resolveMemberFilter(member = {}) {
  if (member.status === 'alumni') return 'alumni';
  if (member.group === 'pi') return 'pi';
  if (member.group === 'researchProfessor') return 'research';
  if (member.group === 'studentResearcher') return 'undergrad';
  if (member.group === 'graduateStudent' && member.course === 'phd') return 'phd';
  return 'ms';
}

function publicationRoleLabel(role) {
  const map = { first: '제1저자', co: '공동저자', corresponding: '교신저자' };
  return map[role] || role;
}


function publicationLinkMatchesPublication(link = {}, publication = {}) {
  const linkId = String(link?.publicationId || link?.id || '').trim();
  const publicationId = String(publication?.id || '').trim();
  if (linkId && publicationId) return linkId === publicationId;
  const linkTitle = String(link?.title || '').trim();
  const publicationTitle = String(publication?.title || '').trim();
  return Boolean(linkTitle && publicationTitle && linkTitle === publicationTitle);
}

function publicationSearchableText(publication = {}) {
  return normalizeSearchText([
    publication.title,
    publication.authors,
    publication.journal,
    publication.year,
    publication.month,
    publication.doi
  ].filter(Boolean).join(' '));
}

function memberSearchableText(member = {}) {
  return normalizeSearchText([
    member.nameKr,
    member.nameEn,
    member.name,
    member.email,
    member.currentPositionKr,
    member.currentPositionEn,
    member.currentPosition
  ].filter(Boolean).join(' '));
}

function updatePublicationPickerGroupVisibility(container) {
  if (!container) return;
  qsa('.publication-picker__group', container).forEach?.(() => {});
}

function filterPublicationPicker(container, query = '') {
  if (!container) return;
  const keyword = normalizeSearchText(query);
  const items = Array.from(container.querySelectorAll('.publication-picker__item'));
  items.forEach((row) => {
    const matched = !keyword || String(row.dataset.search || '').includes(keyword);
    row.hidden = !matched;
    row.style.display = matched ? '' : 'none';
  });
  Array.from(container.querySelectorAll('.publication-picker__group')).forEach((group) => {
    const hasVisibleItems = Array.from(group.querySelectorAll('.publication-picker__item')).some((row) => !row.hidden);
    group.hidden = !hasVisibleItems;
    group.style.display = hasVisibleItems ? '' : 'none';
  });
  let empty = container.querySelector('.publication-picker__empty');
  const anyVisible = items.some((row) => !row.hidden);
  if (!anyVisible) {
    if (!empty) {
      empty = document.createElement('p');
      empty.className = 'muted publication-picker__empty';
      empty.textContent = '검색 결과가 없습니다.';
      container.appendChild(empty);
    }
  } else if (empty) {
    empty.remove();
  }
}

function onPublicationPickerInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.matches('[data-publication-picker-search]')) {
    state.memberPublicationQuery = target.value || '';
    filterPublicationPicker(qs('#member-publication-picker'), state.memberPublicationQuery);
    return;
  }
  if (target.matches('[data-publication-member-search]')) {
    state.publicationMemberQuery = target.value || '';
    filterPublicationPicker(elements.publicationMemberPicker, state.publicationMemberQuery);
  }
}

function bindPublicationSearchInput(container, selector, onUpdate) {
  if (!container) return;
  const input = container.querySelector(selector);
  if (!input || input.dataset.searchBound === 'true') return;
  const apply = () => {
    const query = input.value || '';
    onUpdate(query);
  };
  ['input', 'keyup', 'change', 'search'].forEach((eventName) => {
    input.addEventListener(eventName, apply);
  });
  input.dataset.searchBound = 'true';
}

function resolvePublicationMemberLinks(publication = {}) {
  const derived = state.members.map((member) => {
    const link = (Array.isArray(member.publicationLinks) ? member.publicationLinks : []).find((item) => publicationLinkMatchesPublication(item, publication));
    if (!link) return null;
    return {
      memberId: member.id,
      memberName: memberDisplayName(member),
      email: member.email || '',
      roles: Array.isArray(link.roles) ? link.roles.filter(Boolean) : []
    };
  }).filter(Boolean);
  if (derived.length) return derived;
  return Array.isArray(publication.memberLinks) ? publication.memberLinks.map((item) => ({
    memberId: item.memberId || item.id || '',
    memberName: item.memberName || '',
    email: item.email || '',
    roles: Array.isArray(item.roles) ? item.roles.filter(Boolean) : []
  })) : [];
}

function renderPublicationMemberPicker(selected = []) {
  const container = elements.publicationMemberPicker;
  if (!container) return;
  if (renderPickerReadState(container, 'members')) return;
  const selectedMap = new Map();
  (Array.isArray(selected) ? selected : []).forEach((item) => {
    const key = item.memberId || item.id;
    if (key) selectedMap.set(String(key), item);
  });
  const searchMarkup = `<label class="publication-picker__search-row"><input type="search" class="publication-picker__search-input" data-publication-member-search aria-label="연결할 멤버 검색" placeholder="멤버 이름, 영문 이름, 이메일 검색" value="${escapeHTML(state.publicationMemberQuery)}"></label>`;
  const allMembers = sortMembers(state.members.slice());
  if (!allMembers.length) {
    container.innerHTML = '<p class="muted">등록된 멤버가 없습니다.</p>';
    return;
  }
  const items = allMembers;
  const roleOptions = [['first', '제1저자'], ['co', '공동저자'], ['corresponding', '교신저자']];
  container.innerHTML = `${searchMarkup}<div class="publication-member-picker__list" role="region" aria-label="연결할 멤버 목록" tabindex="0"><section class="publication-picker__group"><div class="publication-picker__table">${items.map((member) => {
    const picked = selectedMap.get(member.id) || {};
    const roles = Array.isArray(picked.roles) ? picked.roles : [];
    const detail = [member.email].filter(Boolean).join(' · ');
    return `<article class="publication-picker__row publication-picker__item" data-search="${escapeHTML(memberSearchableText(member))}"><div class="publication-picker__cell publication-picker__cell--info"><strong>${escapeHTML(memberDisplayName(member,'kr'))}</strong>${detail ? `<small class="muted">${escapeHTML(detail)}</small>` : ''}</div>${roleOptions.map(([role, label]) => `<label class="publication-picker__cell publication-picker__cell--role publication-picker__check"><input type="checkbox" data-publication-member-role="${role}" data-member-id="${escapeHTML(member.id)}" aria-label="${escapeHTML(memberDisplayName(member,'kr'))} ${label}" ${roles.includes(role) ? 'checked' : ''}><span>${label}</span></label>`).join('')}</article>`;
  }).join('')}</div></section></div>`;
  bindPublicationSearchInput(container, '[data-publication-member-search]', (query) => { state.publicationMemberQuery = query; filterPublicationPicker(container, query); });
  filterPublicationPicker(container, state.publicationMemberQuery);
}

function collectPublicationMemberLinks() {
  const picker = elements.publicationMemberPicker;
  if (!picker) return [];
  const roleMap = new Map();
  Array.from(picker.querySelectorAll('[data-publication-member-role]:checked')).forEach((el) => {
    const id = el.dataset.memberId;
    if (!id) return;
    if (!roleMap.has(id)) roleMap.set(id, []);
    roleMap.get(id).push(el.dataset.publicationMemberRole);
  });
  return Array.from(roleMap.entries()).map(([memberId, roles]) => {
    const member = state.members.find((item) => item.id === memberId);
    return {
      memberId,
      memberName: memberDisplayName(member || {}),
      email: member?.email || '',
      roles
    };
  });
}

async function syncPublicationLinksToMembers(publication = {}, memberLinks = []) {
  const linkMap = new Map((Array.isArray(memberLinks) ? memberLinks : []).map((item) => [String(item.memberId), item]));
  const nextMembers = state.members.map((member) => {
    const existingLinks = Array.isArray(member.publicationLinks) ? member.publicationLinks : [];
    const retained = existingLinks.filter((link) => !publicationLinkMatchesPublication(link, publication));
    const selected = linkMap.get(String(member.id));
    const nextLinks = selected
      ? [...retained, {
          publicationId: publication.id,
          title: publication.title || '',
          year: publication.year || '',
          month: publication.month || '',
          journal: publication.journal || '',
          doi: publication.doi || '',
          roles: Array.isArray(selected.roles) ? selected.roles.filter(Boolean) : []
        }]
      : retained;
    return {
      ...member,
      publicationLinks: nextLinks,
      authorshipNote: publicationLinksSummary(nextLinks)
    };
  });
  const changed = nextMembers.filter((member, index) => JSON.stringify(member.publicationLinks || []) !== JSON.stringify(state.members[index]?.publicationLinks || []));
  await Promise.all(changed.map((member) => saveDocument(COLLECTIONS.members, member.id, member)));
  state.members = activeItems(sortMembers(nextMembers));
}

function ensureEditorScrim() {
  let scrim = document.querySelector('.admin-editor-scrim');
  if (scrim) return scrim;
  scrim = document.createElement('div');
  scrim.className = 'admin-editor-scrim';
  scrim.setAttribute('aria-hidden', 'true');
  document.body.appendChild(scrim);
  return scrim;
}

document.addEventListener('DOMContentLoaded', async () => {
  ensureEditorScrim();
  setupAdaptiveGlass(document);
  const requestedTab = new URLSearchParams(location.search).get('tab');
  if (elements.tabButtons.some(button => button.dataset.adminTab === requestedTab)) state.activeTab = requestedTab;
  const pageShortcuts = qsa('.site-nav > a').map(link => ({
    title: link.getAttribute('aria-label'), href: link.getAttribute('href'), icon: link.querySelector('.ph')?.className,
    category: 'pages', group: '홈페이지'
  }));
  setupPublicChrome({ lang: 'kr', page: 'admin', loadSearch() {
    const items = [...pageShortcuts];
    if (!elements.dashboardView.hidden) {
      for (const button of elements.tabButtons) {
        const url = new URL(location.href);
        url.searchParams.set('tab', button.dataset.adminTab);
        items.push({ title: button.textContent.trim(), href: url.pathname + url.search, category: 'admin', group: '관리 메뉴', icon: 'ph ph-shield-check' });
      }
    } else if (!elements.loginView.hidden) {
      items.push({ title: '관리자 로그인', href: '#google-login-button', category: 'admin', group: '관리 메뉴', icon: 'ph ph-lock-key' });
    }
    return { items, partial: false };
  } });
  qs('[data-search-results]').addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname || !url.searchParams.has('tab')) return;
    event.preventDefault();
    if (elements.dashboardView.hidden) return;
    const button = elements.tabButtons.find(item => item.dataset.adminTab === url.searchParams.get('tab'));
    button?.click();
    button?.focus({ preventScroll: true });
  });
  bindEvents();
  renderSetupMessage();
  const previewLink = qs('#admin-preview-link');
  if (previewLink) previewLink.hidden = !['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname);
  const previewBanner = qs('#admin-preview-banner');
  if (previewBanner) previewBanner.hidden = !isLocalAdminPreview;
  const previewExit = qs('#admin-preview-exit');
  if (previewExit) previewExit.hidden = !isLocalAdminPreview;
  renderAllLists();
  setTopbarAuthState(false);

  if (!hasFirebaseConfig) {
    togglePending(false);
    toggleViews(false);
    return;
  }

  togglePending(true);
  let initialUser = auth?.currentUser || null;
  try {
    const redirectCredential = await resolveRedirectResult();
    if (redirectCredential?.user) initialUser = redirectCredential.user;
  } catch (error) {
    console.error(error);
    showNotice(error.message || 'Google 로그인 처리 중 오류가 발생했습니다.', 'danger');
  }

  await handleAuthState(initialUser);

  watchAdminState(async (user) => {
    const currentUid = state.user?.uid || '';
    const nextUid = user?.uid || '';
    if (currentUid === nextUid) return;
    await handleAuthState(user || null);
  });
});

function bindEvents() {
  elements.googleLoginButton?.addEventListener('click', handleGoogleLogin);
  elements.loginShortcutButton?.addEventListener('click', handleGoogleLogin);
  elements.logoutButton?.addEventListener('click', async () => {
    if (!state.user) {
      await handleAuthState(null);
      return;
    }
    await signOutAdmin();
    await handleAuthState(null);
  });
  elements.tabButtons.forEach((button) => button.addEventListener('click', async () => {
    if (state.openEditorKind) {
      const openKind = state.openEditorKind;
      await requestCloseEditor(openKind);
      if (state.openEditorKind === openKind) return;
    }
    setActiveTab(button.dataset.adminTab);
  }));
  elements.tabButtons.forEach((button) => button.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const currentIndex = elements.tabButtons.indexOf(button);
    let nextIndex = currentIndex;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = elements.tabButtons.length - 1;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + elements.tabButtons.length) % elements.tabButtons.length;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % elements.tabButtons.length;
    const nextButton = elements.tabButtons[nextIndex];
    nextButton.click();
    nextButton.focus();
  }));
  elements.memberAddButton?.addEventListener('click', () => { resetMemberForm(); openEditor('member'); });
  elements.projectAddButton?.addEventListener('click', () => { resetProjectForm(); openEditor('project'); });
  elements.publicationAddButton?.addEventListener('click', () => { resetPublicationForm(); openEditor('publication'); });
  elements.patentAddButton?.addEventListener('click', () => { resetPatentForm(); openEditor('patent'); });
  elements.patentForm?.elements.namedItem('status')?.addEventListener('change', updatePatentRegistrationFields);
  qs('#patent-country')?.addEventListener('change', updatePatentCountryFields);
  elements.patentForm?.addEventListener('submit', handlePatentSubmit);
  elements.patentForm?.addEventListener('input', onPatentInventorInput);
  elements.patentForm?.addEventListener('change', onPatentInventorInput);
  elements.patentInventorPicker?.addEventListener('change', onPatentInventorSelection);
  elements.patentInventorOrder?.addEventListener('click', onPatentInventorReorder);
  elements.patentInventorOrder?.addEventListener('click', onPatentInventorOrderAction);
  elements.patentExternalAdd?.addEventListener('click', onPatentExternalAdd);
  elements.patentExternalCancel?.addEventListener('click', resetPatentExternalEditor);
  elements.patentForm?.addEventListener('keydown', onPatentExternalKeydown);
  qs('#patent-reset')?.addEventListener('click', resetPatentForm);
  elements.patentSearchInput?.addEventListener('input', (event) => { state.patentQuery = event.currentTarget.value; state.patentPage = 1; renderPatentsList(); });
  elements.patentFilterTabs?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-patent-filter]');
    if (!button) return;
    state.patentFilter = button.dataset.patentFilter; state.patentPage = 1; renderPatentsList();
  });
  elements.boardAddButton?.addEventListener('click', () => { resetBoardForm(); openEditor('board'); });
  qsa('[data-editor-close]').forEach((button) => button.addEventListener('click', () => requestCloseEditor(button.dataset.editorClose)));
  elements.memberFilterTabs?.addEventListener('click', onMemberFilterClick);
  elements.projectFilterTabs?.addEventListener('click', onProjectFilterClick);
  elements.boardFilterTabs?.addEventListener('click', onBoardFilterClick);
  elements.trashFilterTabs?.addEventListener('click', onTrashFilterClick);
  elements.memberForm?.addEventListener('submit', handleMemberSubmit);
  elements.memberEditorTabs.forEach((button) => button.addEventListener('click', () => {
    setMemberEditorTab(button.dataset.memberEditorTab);
  }));
  elements.memberEditorTabs.forEach((button) => button.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const currentIndex = elements.memberEditorTabs.indexOf(button);
    let nextIndex = currentIndex;
    if (event.key === 'Home') nextIndex = 0;
    if (event.key === 'End') nextIndex = elements.memberEditorTabs.length - 1;
    if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + elements.memberEditorTabs.length) % elements.memberEditorTabs.length;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % elements.memberEditorTabs.length;
    setMemberEditorTab(elements.memberEditorTabs[nextIndex]?.dataset.memberEditorTab, { focusTab: true });
  }));
  elements.memberForm?.addEventListener('invalid', (event) => {
    const panel = event.target.closest?.('[data-member-editor-panel]');
    if (!panel || !panel.hidden) return;
    setMemberEditorTab(panel.dataset.memberEditorPanel, { resetScroll: false });
  }, true);
  elements.memberForm?.elements?.namedItem('nameKr')?.addEventListener('input', syncMemberNameField);
  elements.memberForm?.elements?.namedItem('nameEn')?.addEventListener('input', syncMemberNameField);
  elements.memberForm?.elements?.namedItem('group')?.addEventListener('change', updateMemberEducationVisibility);
  elements.memberForm?.elements?.namedItem('course')?.addEventListener('change', updateMemberEducationVisibility);
  elements.memberForm?.elements?.namedItem('status')?.addEventListener('change', updateMemberEducationVisibility);
  elements.memberSearchInput?.addEventListener('input', (event) => { state.memberQuery = event.currentTarget.value; state.memberPage = 1; renderMembersList(); });
  elements.projectSearchInput?.addEventListener('input', (event) => { state.projectQuery = event.currentTarget.value; state.projectPage = 1; renderProjectsList(); });
  elements.publicationSearchInput?.addEventListener('input', (event) => { state.publicationQuery = event.currentTarget.value; state.publicationPage = 1; renderPublicationsList(); });
  elements.boardSearchInput?.addEventListener('input', (event) => { state.boardQuery = event.currentTarget.value; state.boardPage = 1; renderBoardList(); });
  elements.trashSearchInput?.addEventListener('input', (event) => { state.trashQuery = event.currentTarget.value; state.trashPage = 1; renderTrashList(); });
  elements.memberCourseScheduleAdd?.addEventListener('click', () => {
    markFormDirty(elements.memberForm);
    const current = collectMemberCourseSchedule();
    current.push({ day: '월', time: '', courseName: '', credits: '', description: '' });
    renderMemberCourseSchedule(current);
  });
  elements.memberExperienceList?.addEventListener('click', onMemberExperienceAction);
  elements.memberExperienceAdd?.addEventListener('click', () => {
    const list = elements.memberExperienceList;
    if (!list) return;
    markFormDirty(elements.memberForm);
    list.insertAdjacentHTML('beforeend', experienceRowTemplate({}, list.children.length));
    updateMemberExperienceControls();
    list.lastElementChild?.querySelector('[data-experience-field="period"]')?.focus();
  });
  qs('#member-publication-picker')?.addEventListener('click', onPublicationPickerClick);
  qs('#member-publication-picker')?.addEventListener('input', onPublicationPickerInput);
  elements.publicationMemberPicker?.addEventListener('input', onPublicationPickerInput);
  document.addEventListener('pointerdown', (event) => {
    if (!state.openEditorKind) return;
    if (event.target.closest?.('.record-context-menu')) return;
    if (elements.dialog && !elements.dialog.hidden && elements.dialog.contains(event.target)) return;
    const editor = editorElement(state.openEditorKind);
    if (!editor || editor.hidden) return;
    if (editor.contains(event.target)) return;
    requestCloseEditor(state.openEditorKind);
  });
  document.addEventListener('keydown', (event) => {
    if (event.target.closest?.('.record-context-menu')) return;
    if (elements.dialog && !elements.dialog.hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeDialog(null);
      } else if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229 && event.target === elements.dialogInput) {
        event.preventDefault();
        submitDialog();
      } else {
        trapFocus(event, elements.dialog);
      }
      return;
    }
    const editor = editorElement(state.openEditorKind);
    if (event.key === 'Escape' && state.openEditorKind) {
      event.preventDefault();
      requestCloseEditor(state.openEditorKind);
      return;
    }
    if (editor && !editor.hidden) trapFocus(event, editor);
  });
  elements.projectForm?.addEventListener('submit', handleProjectSubmit);
  elements.publicationForm?.addEventListener('submit', handlePublicationSubmit);
  elements.boardForm?.addEventListener('submit', handleBoardSubmit);
  elements.memberPhotoInput?.addEventListener('change', onMemberPhotoChange);
  elements.memberPhotoRemove?.addEventListener('click', clearMemberPhoto);
  elements.projectFigureInput?.addEventListener('change', onProjectFigureChange);
  elements.projectFigureRemove?.addEventListener('click', clearProjectFigure);
  elements.boardImageInput?.addEventListener('change', onBoardImageChange);
  elements.boardImageRemove?.addEventListener('click', clearBoardImage);
  elements.boardImagePreview?.addEventListener('click', (event) => { const button = event.target.closest?.('[data-board-preview-remove]'); if (!button) return; event.preventDefault(); removeBoardImageAt(Number(button.dataset.boardPreviewRemove)); });
  qs('#member-reset')?.addEventListener('click', resetMemberForm);
  qs('#project-reset')?.addEventListener('click', resetProjectForm);
  qs('#publication-reset')?.addEventListener('click', resetPublicationForm);
  qs('#board-reset')?.addEventListener('click', resetBoardForm);
  bindRecordMenus(elements.memberList, 'member', 'members', {
    edit: loadMemberForm, delete: removeMember, graduate: quickGraduate, restore: quickRestore
  });
  bindRecordMenus(elements.projectList, 'project', 'projects', { edit: loadProjectForm, delete: removeProject });
  bindRecordMenus(elements.publicationList, 'publication', 'publications', { edit: loadPublicationForm, delete: removePublication });
  bindRecordMenus(elements.patentList, 'patent', 'patents', { edit: loadPatentForm, delete: removePatent });
  bindRecordMenus(elements.boardList, 'board', 'board', { edit: loadBoardForm, delete: removeBoard });
  bindRecordMenus(elements.trashList, 'trash', 'trash', { restore: restoreTrash, purge: purgeTrash });
  elements.dialogCancel?.addEventListener('click', () => closeDialog(null));
  elements.dialogConfirm?.addEventListener('click', submitDialog);
  elements.dialog?.addEventListener('cancel', event => {
    event.preventDefault();
    closeDialog(null);
  });
  elements.dialog?.addEventListener('click', (event) => {
    if (event.target === elements.dialog || event.target.closest('[data-dialog-close]')) closeDialog(null);
  });
  [elements.memberForm, elements.projectForm, elements.publicationForm, elements.patentForm, elements.boardForm].forEach((form) => {
    const onEdit = (event) => {
      if (event.target?.matches('[data-patent-inventor-search]')) return;
      markFormDirty(form);
    };
    form?.addEventListener('input', onEdit);
    form?.addEventListener('change', onEdit);
  });
  window.addEventListener('beforeunload', (event) => {
    if (!state.dirtyForms.size) return;
    event.preventDefault();
    event.returnValue = '';
  });
}


function educationLevelForMember(formOrMember = {}) {
  const group = String(formOrMember.group || '').trim();
  const status = String(formOrMember.status || '').trim();
  const course = String(formOrMember.course || formOrMember.enrolledCourse || formOrMember.restoreCourse || '').trim();
  const isAlumni = group === 'alumni' || status === 'alumni';
  if (isAlumni) {
    if (course === 'phd') return 'phd';
    if (course === 'ms') return 'ms';
    return 'ms';
  }
  if (group === 'pi' || group === 'researchProfessor' || course === 'professor' || course === 'postdoc') return 'phd';
  if (course === 'phd') return 'ms';
  if (course === 'ms') return 'bs';
  return 'phd';
}

function firstFilledValue(...values) {
  for (const value of values) {
    const text = String(value || '').trim();
    if (text) return text;
  }
  return '';
}

function degreeValue(payload = {}, key, locale = 'en') {
  const suffix = locale === 'kr' ? 'Kr' : 'En';
  const opposite = locale === 'kr' ? 'En' : 'Kr';
  return firstFilledValue(payload[`${key}${suffix}`], payload[key], payload[`${key}${opposite}`]);
}

function buildEducationLines(payload = {}) {
  const lines = [];
  const bsSchool = degreeValue(payload, 'bachelorsSchool', 'en');
  const bsMajor = degreeValue(payload, 'bachelorsMajor', 'en');
  const msSchool = degreeValue(payload, 'mastersSchool', 'en');
  const msMajor = degreeValue(payload, 'mastersMajor', 'en');
  const phdSchool = degreeValue(payload, 'doctoralSchool', 'en');
  const phdMajor = degreeValue(payload, 'doctoralMajor', 'en');
  if (bsSchool || bsMajor) lines.push(`B.S. ${bsSchool || ''}${bsMajor ? `
${bsMajor}` : ''}`.trim());
  if (msSchool || msMajor) lines.push(`M.S. ${msSchool || ''}${msMajor ? `
${msMajor}` : ''}`.trim());
  if (phdSchool || phdMajor) lines.push(`Ph.D. ${phdSchool || ''}${phdMajor ? `
${phdMajor}` : ''}`.trim());
  return lines.join('\n');
}


function updateMemberEducationVisibility() {
  const form = elements.memberForm;
  if (!form) return;
  syncMemberCourseAndStatus(form);
  const group = String(form.elements.namedItem('group')?.value || '').trim();
  const course = String(form.elements.namedItem('course')?.value || '').trim();
  const status = String(form.elements.namedItem('status')?.value || '').trim();
  const level = educationLevelForMember({ group, course, status });
  const showBs = ['bs','ms','phd'].includes(level);
  const showMs = ['ms','phd'].includes(level);
  const showPhd = level === 'phd';
  qsa('.degree-field[data-degree-level="bs"]').forEach((el) => el.hidden = !showBs);
  qsa('.degree-field[data-degree-level="ms"]').forEach((el) => el.hidden = !showMs);
  qsa('.degree-field[data-degree-level="phd"]').forEach((el) => el.hidden = !showPhd);
  const isPi = group === 'pi' || course === 'professor';
  if (elements.memberCourseScheduleWrap) elements.memberCourseScheduleWrap.hidden = !isPi;
  if (elements.memberCoursesNoteField) elements.memberCoursesNoteField.hidden = !isPi;
  const showProjects = memberProjectSectionVisible(group, course, status);
  if (elements.memberRelatedProjectsField) elements.memberRelatedProjectsField.hidden = !showProjects;
  if (elements.memberProjectPickerLabel) elements.memberProjectPickerLabel.textContent = memberProjectPickerTitle(group, course);
}

function renderMemberPublicationPicker(selected = []) {
  const container = qs('#member-publication-picker');
  if (!container) return;
  if (renderPickerReadState(container, 'publications')) return;
  const selectedItems = Array.isArray(selected) ? selected : [];
  const selectedMap = new Map();
  selectedItems.forEach((item) => {
    const key = item.publicationId || item.id || item.title;
    if (key) selectedMap.set(String(key), item);
  });
  const searchMarkup = `<label class="publication-picker__search-row"><input type="search" class="publication-picker__search-input" data-publication-picker-search aria-label="연결할 논문 검색" placeholder="논문 제목, 저자, 저널, DOI 검색" value="${escapeHTML(state.memberPublicationQuery)}"></label>`;
  if (!state.publications.length) {
    container.innerHTML = `<p class="muted">등록된 논문이 없습니다. 논문 관리에서 먼저 논문을 추가해주세요.</p>`;
    return;
  }
  const items = state.publications.slice();
  const groups = Object.entries(groupBy(items, (pub) => pub.year || '미정'))
    .sort((a, b) => numericYearSort(b[0]) - numericYearSort(a[0]));
  const toolbar = `
    ${searchMarkup}
    <div class="publication-picker__toolbar">
      <button type="button" class="small-button" data-publication-bulk="all">모두 선택</button>
      <button type="button" class="small-button" data-publication-bulk="first">제1저자 전체</button>
      <button type="button" class="small-button" data-publication-bulk="co">공동저자 전체</button>
      <button type="button" class="small-button" data-publication-bulk="corresponding">교신저자 전체</button>
      <button type="button" class="small-button secondary" data-publication-bulk="clear">전체 해제</button>
    </div>
  `;
  const list = groups.map(([year, yearItems]) => `
    <section class="publication-picker__group">
      <div class="publication-picker__group-title">${escapeHTML(year)}</div>
      <div class="publication-picker__table">
        ${yearItems.map((pub) => {
          const picked = selectedMap.get(pub.id) || selectedMap.get(pub.title) || {};
          const roles = Array.isArray(picked.roles) ? picked.roles : [];
          const meta = [publicationYearMonthLabel(pub), pub.journal].filter(Boolean).join(' · ');
          return `
            <article class="publication-picker__row publication-picker__item" data-search="${escapeHTML(publicationSearchableText(pub))}">
              <div class="publication-picker__cell publication-picker__cell--info">
                <strong>${escapeHTML(pub.title)}</strong>
                ${meta ? `<small class="muted">${escapeHTML(meta)}</small>` : ''}
              </div>
              <label class="publication-picker__cell publication-picker__cell--role publication-picker__check"><input type="checkbox" data-pub-role="first" data-pub-id="${escapeHTML(pub.id)}" aria-label="${escapeHTML(pub.title)} 제1저자" ${roles.includes('first') ? 'checked' : ''}><span aria-hidden="true">제1저자</span></label>
              <label class="publication-picker__cell publication-picker__cell--role publication-picker__check"><input type="checkbox" data-pub-role="co" data-pub-id="${escapeHTML(pub.id)}" aria-label="${escapeHTML(pub.title)} 공동저자" ${roles.includes('co') ? 'checked' : ''}><span aria-hidden="true">공동저자</span></label>
              <label class="publication-picker__cell publication-picker__cell--role publication-picker__check"><input type="checkbox" data-pub-role="corresponding" data-pub-id="${escapeHTML(pub.id)}" aria-label="${escapeHTML(pub.title)} 교신저자" ${roles.includes('corresponding') ? 'checked' : ''}><span aria-hidden="true">교신저자</span></label>
            </article>
          `;
        }).join('')}
      </div>
    </section>
  `).join('');
  container.innerHTML = toolbar + `<div class="member-paper-list" tabindex="0" role="region" aria-label="연결할 논문 목록">${list}</div>`;
  bindPublicationSearchInput(container, '[data-publication-picker-search]', (query) => { state.memberPublicationQuery = query; filterPublicationPicker(container, query); });
  filterPublicationPicker(container, state.memberPublicationQuery);
}


function onPublicationPickerClick(event) {
  const button = event.target.closest('[data-publication-bulk]');
  if (!button) return;
  const picker = qs('#member-publication-picker');
  if (!picker) return;
  const action = button.dataset.publicationBulk;
  markFormDirty(elements.memberForm);
  if (action === 'clear') {
    picker.querySelectorAll('[data-pub-role]').forEach((input) => {
      input.checked = false;
    });
    return;
  }
  if (action === 'all') {
    picker.querySelectorAll('[data-pub-role]').forEach((input) => {
      input.checked = true;
    });
    return;
  }
  picker.querySelectorAll(`[data-pub-role="${action}"]`).forEach((input) => {
    input.checked = true;
  });
}

function collectMemberPublicationLinks() {
  const picker = qs('#member-publication-picker');
  if (!picker) return [];
  const existing = state.editingMember?.publicationLinks || [];
  if (picker.dataset.ready !== 'true') return structuredClone(existing);
  const roleMap = new Map();
  Array.from(picker.querySelectorAll('[data-pub-role]:checked')).forEach((el) => {
    const id = el.dataset.pubId;
    if (!id) return;
    if (!roleMap.has(id)) roleMap.set(id, []);
    roleMap.get(id).push(el.dataset.pubRole);
  });
  const links = Array.from(roleMap.entries()).map(([id, roles]) => {
    const pub = state.publications.find((item) => item.id === id);
    return {
      publicationId: id,
      title: pub?.title || '',
      year: pub?.year || '',
      month: pub?.month || '',
      journal: pub?.journal || '',
      roles
    };
  });
  const offeredIds = new Set(Array.from(picker.querySelectorAll('[data-pub-id]')).map((input) => input.dataset.pubId));
  return [...links, ...existing.filter((link) => !offeredIds.has(String(link.publicationId || link.id || '')))];
}

function publicationLinksSummary(links = []) {
  if (!Array.isArray(links) || !links.length) return '';
  return links.map((item) => {
    const roleText = Array.isArray(item.roles) ? item.roles.map((key) => publicationRoleLabel(key)).join(', ') : '';
    return `${item.title}${roleText ? ` (${roleText})` : ''}`;
  }).join('\n');
}

function renderSetupMessage() {
  if (!elements.authNotice) return;
  if (isLocalDevMode) {
    elements.authNotice.hidden = false;
    elements.authNotice.textContent = '로컬 개발 모드입니다. localhost에서는 Google 로그인 없이 관리자 화면을 미리볼 수 있으며, 변경사항은 이 브라우저의 localStorage에 저장됩니다.';
    if (elements.googleLoginButton) elements.googleLoginButton.textContent = '로컬 개발 모드 시작';
    if (elements.loginShortcutButton) elements.loginShortcutButton.textContent = '로컬 관리자';
    return;
  }
  if (!hasFirebaseConfig) {
    elements.authNotice.hidden = false;
    elements.authNotice.textContent = 'firebase-config.js 설정을 입력하면 Google 로그인과 관리자 저장 기능이 활성화됩니다.';
    return;
  }
  elements.authNotice.textContent = '';
  elements.authNotice.hidden = true;
  if (elements.googleLoginButton) elements.googleLoginButton.textContent = 'Google 계정으로 로그인';
  if (elements.loginShortcutButton) elements.loginShortcutButton.textContent = '로그인';
}

async function handleGoogleLogin() {
  if (!hasFirebaseConfig) {
    showNotice('먼저 firebase-config.js를 채워주세요.', 'warning');
    return;
  }
  togglePending(true);
  elements.googleLoginButton?.setAttribute('disabled', 'disabled');
  elements.loginShortcutButton?.setAttribute('disabled', 'disabled');
  showNotice(isLocalDevMode ? '로컬 개발 모드로 관리자 화면을 엽니다.' : 'Google 로그인 창을 엽니다.', 'info');
  try {
    const credential = await signInAdminWithGoogle();
    if (credential?.user) {
      await handleAuthState(credential.user);
      return;
    }
    showNotice(isLocalDevMode ? '로컬 관리자 모드가 활성화되었습니다.' : '계정 선택 후 다시 관리자 페이지로 돌아옵니다.', 'info');
  } catch (error) {
    console.error(error);
    togglePending(false);
    toggleViews(false);
    showNotice(adminErrorMessage(error, 'Google 로그인에 실패했습니다.'), 'danger');
  } finally {
    elements.googleLoginButton?.removeAttribute('disabled');
    elements.loginShortcutButton?.removeAttribute('disabled');
  }
}

async function handleAuthState(user) {
  const generation = ++state.authGeneration;
  const previousUid = state.user?.uid || '';
  state.user = user || null;
  state.authResolved = true;
  togglePending(false);
  toggleViews(Boolean(state.user));
  setTopbarAuthState(Boolean(state.user), state.user?.email || '');
  if (previousUid && previousUid !== state.user?.uid) teardownListeners();
  if (!state.user) {
    if (state.openEditorKind) closeEditor(state.openEditorKind);
    teardownListeners();
    state.seeded = false;
    renderProjectLeadOptions();
    return;
  }
  if (previousUid === state.user.uid && adminSubscriptions.keys().length) return;
  renderAdminLoadingState();
  await ensureSeeded();
  if (generation !== state.authGeneration || !state.user) return;
  attachListeners();
  setActiveTab(state.activeTab || 'members');
  renderProjectLeadOptions();
  if (previousUid !== state.user.uid) showNotice(isLocalAdminPreview ? '관리자 화면 미리보기입니다.' : '관리자로 로그인되었습니다.', 'success');
}

function togglePending(isPending) {
  if (elements.authLoading) elements.authLoading.hidden = !isPending;
  if (!isPending) return;
  if (elements.loginView) elements.loginView.hidden = true;
  if (elements.dashboardView) elements.dashboardView.hidden = true;
  setTopbarAuthState(false);
}

function toggleViews(isAuthenticated) {
  if (elements.loginView) elements.loginView.hidden = isAuthenticated;
  if (elements.dashboardView) elements.dashboardView.hidden = !isAuthenticated;
  setTopbarAuthState(isAuthenticated, state.user?.email || '');
}

async function ensureSeeded() {
  // 운영 배포 환경에서는 fallback 데이터를 Firestore에 자동으로 쓰지 않습니다.
  // 이전 버전에서는 관리자 접속 시 기본 데이터가 다시 섞여 들어가
  // 홈/멤버/과제/논문 화면에 예전 데이터가 순간적으로 보이는 문제가 있었습니다.
  state.seeded = true;
}

function renderAdminLoadingState() {
  const skeleton = '<div class="admin-list-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>';
  [elements.memberList, elements.projectList, elements.publicationList, elements.patentList, elements.boardList, elements.trashList]
    .forEach((container) => { if (container) container.innerHTML = skeleton; });
  [elements.summaryMembers, elements.summaryProjects, elements.summaryPublications, elements.summaryPatents, elements.summaryBoard, elements.summaryTrash]
    .forEach((summary) => { if (summary) summary.textContent = '—'; });
  showNotice('관리자 콘텐츠를 불러오는 중입니다.', 'info');
}


function normalizedAdminItems(key, items) {
  if (key === 'members') return activeItems(useLiveAdminData || localSnapshots.members ? sortMembers(items) : sortMembers(mergeMembers(FALLBACK_MEMBERS, items)));
  if (key === 'projects') return activeItems(useLiveAdminData ? sortProjects(items) : sortProjects(mergeProjects(FALLBACK_PROJECTS, items)));
  if (key === 'publications') return activeItems(useLiveAdminData || localSnapshots.publications ? sortPublications(items) : sortPublications(mergePublications(FALLBACK_PUBLICATIONS, items)));
  if (key === 'patents') return activeItems(sortPatents(items));
  if (key === 'board') return activeItems(useLiveAdminData ? sortBoardPosts(items) : sortBoardPosts(mergeBoardPosts(FALLBACK_BOARD_POSTS, items)));
  return sortTrashItems(items);
}

const adminCounts = createAdminCounts({
  keys: ADMIN_COLLECTIONS.map(({ key }) => key),
  async readCount(key) {
    const { name } = ADMIN_COLLECTIONS.find((item) => item.key === key);
    // Local previews merge fixtures with local edits; production reads only the
    // aggregation result and never loads unopened collections for these totals.
    if (!useLiveAdminData) return normalizedAdminItems(key, await fetchCollection(name)).length;
    return fetchCollectionCount(name, { includeDeleted: key === 'trash' });
  },
  onChange() {
    renderSummary();
    renderAdminReadNotice();
  }
});
let stopCountWrites = null;

const adminSubscriptions = createAdminSubscriptions({
  subscribe(key, onData, onError) {
    const { name } = ADMIN_COLLECTIONS.find((item) => item.key === key);
    return listenCollection(name, onData, onError);
  },
  onStart(key) {
    state.collectionReads.set(key, { ...state.collectionReads.get(key), status: 'loading', error: null });
    renderAdminCollection(key);
  },
  onStop(key) {
    state.collectionReads.set(key, { ...state.collectionReads.get(key), status: 'idle' });
  },
  onData(key, items) {
    state.collectionReads.set(key, { status: 'ready', hasData: true });
    state[key] = normalizedAdminItems(key, items);
    adminCounts.accept(key, state[key].length);
    renderAdminCollection(key);
    renderPendingEditorPickers(key);
    renderSummary();
    renderAdminReadNotice();
    if (key === 'trash') cleanupExpiredTrash().catch((error) => console.error(error));
  },
  onError(key, error) {
    state.collectionReads.set(key, { ...state.collectionReads.get(key), status: 'error', error });
    renderAdminCollection(key);
    renderPendingEditorPickers(key);
    renderSummary();
    renderAdminReadNotice();
  }
});

function renderAdminCollection(key) {
  if (key !== state.activeTab) return;
  const render = { members: renderMembersList, projects: renderProjectsList, publications: renderPublicationsList, patents: renderPatentsList, board: renderBoardList, trash: renderTrashList };
  render[key]?.();
}

function syncAdminSubscriptions() {
  adminSubscriptions.sync(adminSubscriptionKeys(state));
  adminSubscriptions.keys().forEach(renderPendingEditorPickers);
  renderSummary();
  renderAdminReadNotice();
}

function attachListeners() {
  teardownListeners();
  ADMIN_COLLECTIONS.forEach(({ key }) => state.collectionReads.set(key, { status: 'idle', hasData: !useLiveAdminData }));
  adminCounts.start();
  stopCountWrites = watchCollectionWrites((name) => {
    const entry = ADMIN_COLLECTIONS.find((item) => item.name === name);
    if (!entry || !state.user || adminSubscriptions.keys().includes(entry.key)) return;
    adminCounts.refresh([entry.key], { force: true });
  });
  syncAdminSubscriptions();
  adminCounts.refresh(ADMIN_COLLECTIONS.map(({ key }) => key).filter((key) => !adminSubscriptions.keys().includes(key)));
}

function teardownListeners() {
  stopCountWrites?.();
  stopCountWrites = null;
  adminCounts.clear();
  adminSubscriptions.clear();
  state.collectionReads.clear();
  renderAdminReadNotice();
}

function renderPickerReadState(container, key) {
  const read = state.collectionReads.get(key);
  if (!useLiveAdminData || read?.hasData) {
    container.dataset.ready = 'true';
    return false;
  }
  container.dataset.ready = 'false';
  const text = read?.status === 'error' ? adminReadErrorMessage(key)
    : read?.status === 'loading' ? '연결할 목록을 불러오는 중입니다.' : '연구 연결 탭을 열면 목록을 불러옵니다.';
  container.innerHTML = `<p class="muted" role="status">${escapeHTML(text)}</p>`;
  return true;
}

// Refresh untouched controls, but never replace choices or text that an
// administrator is editing. A dependency arriving for the first time still
// populates its empty picker even if other fields have already been changed.
function renderPendingEditorPickers(key) {
  if (state.openEditorKind === 'member' && state.memberEditorTab === 'research') {
    if (key === 'projects' && (elements.memberProjectPicker?.dataset.ready !== 'true' || !isFormDirty('member'))) renderMemberProjectPicker(state.editingMember?.projectLinks || []);
    const picker = qs('#member-publication-picker');
    if (key === 'publications' && (picker?.dataset.ready !== 'true' || !isFormDirty('member'))) renderMemberPublicationPicker(state.editingMember?.publicationLinks || []);
  }
  if (key === 'members' && state.openEditorKind === 'publication' && (elements.publicationMemberPicker?.dataset.ready !== 'true' || !isFormDirty('publication'))) {
    renderPublicationMemberPicker(resolvePublicationMemberLinks(state.editingPublication || {}));
  }
  if (key === 'members' && state.openEditorKind === 'project' && (elements.projectPrincipalInvestigator?.dataset.ready !== 'true' || !isFormDirty('project'))) renderProjectLeadOptions();
  if (key === 'members' && state.openEditorKind === 'patent') renderPatentInventorPicker();
}

function requireEditorMembers() {
  if (!useLiveAdminData || (state.collectionReads.get('members')?.hasData && state.collectionReads.get('members')?.status === 'ready')) return true;
  showNotice('연결할 멤버 목록을 먼저 불러와야 저장할 수 있습니다. 목록을 불러오는 중이거나 읽기 오류가 있는지 확인해주세요.', 'warning');
  return false;
}

function renderSummary() {
  ADMIN_COLLECTIONS.forEach(({ key, summary }) => {
    const read = state.collectionReads.get(key);
    const count = adminCounts.get(key);
    if (elements[summary]) {
      elements[summary].textContent = count?.count ?? (useLiveAdminData && !read?.hasData ? '—' : state[key].length);
      elements[summary].title = count?.status === 'error' ? '항목 수를 갱신하지 못했습니다. 페이지를 새로고침하여 다시 확인해주세요.'
        : read?.hasData && read.status === 'idle' ? '마지막으로 불러온 항목 수' : '';
    }
  });
}

function adminReadErrorMessage(key) {
  const { name, label } = ADMIN_COLLECTIONS.find((item) => item.key === key);
  const context = `${label}(${name}) 데이터를 불러오지 못했습니다.`;
  const message = adminErrorMessage(state.collectionReads.get(key)?.error, context, { collection: name, operation: 'read' });
  return message.startsWith(context) ? message : `${context} ${message}`;
}

function renderAdminReadNotice() {
  const notice = qs('#admin-data-notice');
  if (!notice) return;
  const required = new Set(adminSubscriptionKeys(state));
  const failed = ADMIN_COLLECTIONS.filter(({ key }) => required.has(key) && state.collectionReads.get(key)?.status === 'error');
  const countFailed = ADMIN_COLLECTIONS.filter(({ key }) => adminCounts.get(key)?.status === 'error' && !failed.some((item) => item.key === key));
  notice.textContent = [
    ...failed.map(({ key }) => adminReadErrorMessage(key)),
    ...countFailed.map(({ key, name, label }) => adminErrorMessage(adminCounts.get(key).error, `${label} 항목 수를 불러오지 못했습니다.`, { collection: name, operation: 'read' }))
  ].join(' ');
  notice.hidden = failed.length + countFailed.length === 0;
}

function renderCollectionReadState(key) {
  const read = state.collectionReads.get(key);
  if (!read || read.hasData) return false;
  const { list, pagination, label } = ADMIN_COLLECTIONS.find((item) => item.key === key);
  if (elements[pagination]) elements[pagination].innerHTML = '';
  if (elements[list]) elements[list].innerHTML = read.status === 'error'
    ? `<div class="admin-empty" role="status"><strong>${escapeHTML(label)} 데이터를 불러오지 못했습니다.</strong><span>${escapeHTML(adminReadErrorMessage(key))}</span><span>설정을 확인한 뒤 페이지를 새로고침해주세요.</span></div>`
    : '<div class="admin-list-skeleton" aria-hidden="true"><span></span><span></span><span></span></div>';
  return true;
}

function sortTrashItems(items = []) {
  return [...(Array.isArray(items) ? items : [])].sort((a, b) => String(b.deletedAt || '').localeCompare(String(a.deletedAt || '')));
}

function trashTypeLabel(type = '') {
  const map = { member: '멤버', project: '과제', publication: '논문', patent: '특허', board: '게시판' };
  return map[type] || '기타';
}

function trashTitle(item = {}) {
  return item.title || item.payload?.title || item.payload?.nameKr || item.payload?.nameEn || item.payload?.name || item.originalId || '제목 없음';
}

function storagePathsForPayload(payload = {}) {
  return [payload?.photoPath, payload?.figurePath, payload?.imagePath]
    .map((value) => String(value || '').trim())
    .filter((value) => value && !value.startsWith('inline:') && !value.startsWith('data:'));
}

let trashCleanupRunning = false;
async function cleanupExpiredTrash() {
  if (trashCleanupRunning || !state.user || !state.trash.length) return;
  const now = Date.now();
  const expired = state.trash.filter((item) => {
    const time = Date.parse(String(item.purgeAfterAt || ''));
    return Number.isFinite(time) && time <= now;
  });
  if (!expired.length) return;
  trashCleanupRunning = true;
  try {
    for (const item of expired) {
      await permanentlyDeleteTrashItem(item, { silent: true });
    }
  } finally {
    trashCleanupRunning = false;
  }
}

async function moveItemToTrash(itemType, collectionName, item, title) {
  const now = new Date();
  const deletedAt = now.toISOString();
  const purgeAfterAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const payload = { ...item, deleted: false, deletedAt: '', purgeAfterAt: '', trashExpired: false };
  const trashId = `${itemType}__${item.id}`;
  const trashEntry = {
    id: trashId,
    itemType,
    originalCollection: collectionName,
    originalId: item.id,
    title,
    deletedAt,
    purgeAfterAt,
    payload
  };
  await saveDocument(COLLECTIONS.trash, trashId, trashEntry);
  // Keep the original content only in private trash; public readers get a tombstone.
  await saveDocument(collectionName, item.id, {
    id: item.id,
    deleted: true,
    deletedAt,
    purgeAfterAt,
    trashExpired: false
  }, { merge: false });
  return trashEntry;
}

function confirmMoveToTrash(label, title) {
  return openDialog({
    title: `${label} 휴지통으로 이동할까요?`,
    message: `“${title}” 항목은 휴지통에서 30일 동안 복원할 수 있습니다.`,
    type: 'confirm', confirmText: '휴지통으로 이동', destructive: true
  });
}

async function restoreTrashItem(item) {
  const payload = item?.payload || null;
  if (!item || !payload) return;
  await saveDocument(item.originalCollection || COLLECTIONS[item.itemType], item.originalId, {
    ...payload,
    deleted: false,
    deletedAt: '',
    purgeAfterAt: '',
    trashExpired: false
  });
  await deleteDocumentById(COLLECTIONS.trash, item.id);
}

async function permanentlyDeleteTrashItem(item, options = {}) {
  if (!item) return;
  const payload = item.payload || {};
  for (const path of storagePathsForPayload(payload)) {
    try { await deleteStoragePath(path); } catch (error) { console.warn(error); }
  }
  await saveDocument(item.originalCollection || COLLECTIONS[item.itemType], item.originalId, {
    id: item.originalId,
    deleted: true,
    deletedAt: item.deletedAt || new Date().toISOString(),
    purgeAfterAt: item.purgeAfterAt || '',
    trashExpired: true
  }, { merge: false });
  await deleteDocumentById(COLLECTIONS.trash, item.id);
  if (!options.silent) showNotice('휴지통 항목이 영구 삭제되었습니다.', 'success');
}

const dialogState = { resolve: null, type: 'alert' };

function openDialog({ title = '확인', message = '', inputLabel = '입력', defaultValue = '', type = 'alert', confirmText = '확인', cancelText = '취소', destructive = false } = {}) {
  return new Promise((resolve) => {
    if (!elements.dialog || dialogState.resolve) return resolve(null);
    state.dialogReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogState.resolve = resolve;
    dialogState.type = type;
    elements.dialogTitle.textContent = title;
    elements.dialogMessage.textContent = message;
    elements.dialogInputLabel.textContent = inputLabel;
    elements.dialogInput.value = defaultValue;
    elements.dialogInputWrap.hidden = type !== 'prompt';
    elements.dialogCancel.hidden = type === 'alert';
    elements.dialogCancel.textContent = cancelText;
    elements.dialogConfirm.textContent = confirmText;
    elements.dialogConfirm.classList.toggle('is-danger', destructive);
    elements.dialog.setAttribute('role', destructive ? 'alertdialog' : 'dialog');
    elements.dialog.hidden = false;
    document.body.classList.add('modal-open');
    const initialFocus = type === 'prompt' ? elements.dialogInput : destructive ? elements.dialogCancel : elements.dialogConfirm;
    initialFocus.setAttribute('autofocus', '');
    elements.dialog.showModal();
    initialFocus.removeAttribute('autofocus');
    initialFocus.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      if (elements.dialog.open) elements.dialog.classList.add('is-open');
    });
  });
}


function closeDialog(result = null) {
  if (!dialogState.resolve) return;
  elements.dialog.classList.remove('is-open');
  const resolve = dialogState.resolve;
  dialogState.resolve = null;
  const returnFocus = state.dialogReturnFocus;
  state.dialogReturnFocus = null;
  elements.dialog.close();
  elements.dialog.hidden = true;
  if (!state.openEditorKind) document.body.classList.remove('modal-open');
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  resolve(result);
}

function submitDialog() {
  if (dialogState.type === 'prompt') closeDialog(elements.dialogInput.value);
  else closeDialog(true);
}

function renderProjectLeadOptions() {
  if (!elements.projectPrincipalInvestigator) return;
  const currentProject = state.editingProject || {};
  const currentMember = resolveProjectInvestigatorMember(currentProject);
  const currentValue = currentMember?.id || currentProject.principalInvestigatorId || currentProject.principalInvestigator || '';
  if (useLiveAdminData && !state.collectionReads.get('members')?.hasData) {
    elements.projectPrincipalInvestigator.dataset.ready = 'false';
    elements.projectPrincipalInvestigator.disabled = true;
    elements.projectPrincipalInvestigator.innerHTML = `<option value="${escapeHTML(currentValue)}">${escapeHTML(currentProject.principalInvestigator || '멤버 목록을 불러오는 중입니다.')}</option>`;
    return;
  }
  elements.projectPrincipalInvestigator.dataset.ready = 'true';
  elements.projectPrincipalInvestigator.disabled = false;
  const candidates = sortMembers(state.members).filter((member) => member.status !== 'alumni' && ['pi', 'researchProfessor'].includes(member.group));
  const seen = new Set();
  const options = ['<option value="">선택</option>'];
  candidates.forEach((member) => {
    if (!member?.id || seen.has(member.id)) return;
    seen.add(member.id);
    const displayName = String(memberDisplayName(member) || member.nameEn || member.name || '').trim();
    if (!displayName) return;
    const role = member.group === 'pi' ? '지도교수' : '연구교수 / 박사후연구원';
    options.push(`<option value="${escapeHTML(member.id)}">${escapeHTML(displayName)} · ${escapeHTML(role)}</option>`);
  });
  if (currentValue && !candidates.some((member) => member.id === currentValue)) {
    const fallbackText = currentProject.principalInvestigator || currentValue;
    options.push(`<option value="${escapeHTML(currentValue)}">${escapeHTML(fallbackText)}</option>`);
  }
  elements.projectPrincipalInvestigator.innerHTML = options.join('');
  elements.projectPrincipalInvestigator.value = currentValue;
}


function setActiveTab(tabName) {
  state.activeTab = tabName;
  elements.tabButtons.forEach((button) => {
    const selected = button.dataset.adminTab === tabName;
    const panelId = `admin-panel-${button.dataset.adminTab}`;
    button.id ||= `admin-tab-${button.dataset.adminTab}`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', panelId);
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    button.classList.toggle('is-active', selected);
  });
  elements.panels.forEach((panel) => {
    const selected = panel.dataset.panel === tabName;
    panel.id ||= `admin-panel-${panel.dataset.panel}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', `admin-tab-${panel.dataset.panel}`);
    panel.hidden = !selected;
  });
  syncAdminSubscriptions();
  renderAdminCollection(tabName);
}

function onMemberFilterClick(event) {
  const button = event.target.closest('[data-member-filter]');
  if (!button) return;
  state.memberFilter = button.dataset.memberFilter;
  state.memberPage = 1;
  renderMembersList();
}
function onProjectFilterClick(event) {
  const button = event.target.closest('[data-project-filter]');
  if (!button) return;
  state.projectFilter = button.dataset.projectFilter;
  state.projectPage = 1;
  renderProjectsList();
}
function selectPublicationYear(year) {
  state.publicationFilter = year;
  state.publicationPage = 1;
  renderPublicationsList();
}
function onBoardFilterClick(event) {
  const button = event.target.closest('[data-board-filter]');
  if (!button) return;
  state.boardFilter = button.dataset.boardFilter;
  state.boardPage = 1;
  renderBoardList();
}
function onTrashFilterClick(event) {
  const button = event.target.closest('[data-trash-filter]');
  if (!button) return;
  state.trashFilter = button.dataset.trashFilter;
  state.trashPage = 1;
  renderTrashList();
}

function onMemberPhotoChange(event) {
  updateFileInputLabel(event.currentTarget, elements.memberPhotoFileName);
  const [file] = event.currentTarget.files || [];
  state.pendingMemberFile = file || null;
  state.memberPhotoRemoved = false;
  if (state.pendingMemberPreview) URL.revokeObjectURL(state.pendingMemberPreview);
  state.pendingMemberPreview = file ? URL.createObjectURL(file) : '';
  renderMemberPhotoPreview();
}
function clearMemberPhoto() {
  markFormDirty(elements.memberForm);
  state.pendingMemberFile = null;
  state.memberPhotoRemoved = true;
  if (state.pendingMemberPreview) URL.revokeObjectURL(state.pendingMemberPreview);
  state.pendingMemberPreview = '';
  if (elements.memberPhotoInput) elements.memberPhotoInput.value = '';
  updateFileInputLabel(elements.memberPhotoInput, elements.memberPhotoFileName);
  renderMemberPhotoPreview();
}

async function downloadPreviewImage(img, file, name) {
  try {
    let blob = file;
    if (!blob) {
      const response = await fetch(img.currentSrc || img.src);
      if (!response.ok) throw new Error('Image unavailable');
      blob = await response.blob();
    }
    if (!blob.type.startsWith('image/')) throw new Error('Invalid image type');
    const extensions = { 'image/jpeg': 'jpg', 'image/svg+xml': 'svg', 'image/x-icon': 'ico' };
    const extension = extensions[blob.type] || blob.type.slice(6).replace(/[^a-z0-9]/gi, '');
    const filename = (file?.name || name).replace(/\.[a-z0-9]+$/i, '').replace(/[\\/:*?"<>|]/g, '-');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filename}.${extension}`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch {
    showNotice('이미지를 다운로드할 수 없습니다. 파일이 열리는지 확인해 주세요.', 'warning');
  }
}

// Keep file selection and removal in the editor draft. Only its Save button persists them.
function addAttachmentMenu(preview, { name, input, file, remove }) {
  const image = preview.querySelector('img');
  const label = `${name} 메뉴`;
  const trigger = menuTrigger(label);
  trigger.classList.add('attachment-menu-trigger');
  preview.append(trigger);
  const items = [];
  if (input) items.push({ label: image ? '파일 교체…' : '파일 선택…', icon: menuIcons.attach, action: () => input.click() });
  if (image) {
    items.push({ label: '이미지 다운로드', icon: menuIcons.download, action: () => downloadPreviewImage(image, file, name) });
    items.push('separator', { label: '첨부에서 제거', icon: menuIcons.trash, action: remove, destructive: true });
  }
  const open = (x, y) => openContextMenu({ x, y, trigger, label, items });
  trigger.addEventListener('click', () => open());
  preview.oncontextmenu = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.clientX || event.clientY) open(event.clientX, event.clientY);
    else trigger.click();
  };
}

function renderMemberPhotoPreview() {
  const url = state.pendingMemberPreview || (!state.memberPhotoRemoved ? state.editingMember?.photoUrl : '') || '';
  if (!elements.memberPhotoPreview) return;
  elements.memberPhotoPreview.innerHTML = url ? `<img src="${escapeHTML(rootAsset(url, root))}" alt="preview">` : `<span>${escapeHTML(getInitials(state.editingMember?.name || 'GEH'))}</span>`;
  addAttachmentMenu(elements.memberPhotoPreview, {
    name: '멤버 사진', input: elements.memberPhotoInput, file: state.pendingMemberFile,
    remove: () => {
      clearMemberPhoto();
      elements.memberPhotoPreview.querySelector('.attachment-menu-trigger')?.focus();
    }
  });
}

function onProjectFigureChange(event) {
  const [file] = event.currentTarget.files || [];
  state.pendingProjectFile = file || null;
  if (state.pendingProjectPreview) URL.revokeObjectURL(state.pendingProjectPreview);
  state.pendingProjectPreview = file ? URL.createObjectURL(file) : '';
  renderProjectFigurePreview();
}
function clearProjectFigure() {
  markFormDirty(elements.projectForm);
  state.pendingProjectFile = null;
  if (state.pendingProjectPreview) URL.revokeObjectURL(state.pendingProjectPreview);
  state.pendingProjectPreview = '';
  if (elements.projectFigureInput) elements.projectFigureInput.value = '';
  if (state.editingProject) state.editingProject.figureUrl = '';
  renderProjectFigurePreview();
}
function renderProjectFigurePreview() {
  const url = state.pendingProjectPreview || state.editingProject?.figureUrl || '';
  if (!elements.projectFigurePreview) return;
  elements.projectFigurePreview.innerHTML = url ? `<img src="${escapeHTML(rootAsset(url, root))}" alt="preview">` : `<span>16:9</span>`;
}

function revokeBoardPreviewUrls() {
  if (!Array.isArray(state.pendingBoardPreviews)) return;
  state.pendingBoardPreviews.forEach((url) => { try { URL.revokeObjectURL(url); } catch {} });
}

function uniqueBoardStrings(values = []) {
  const seen = new Set();
  return (Array.isArray(values) ? values : [])
    .map((value) => String(value || '').trim())
    .filter((value) => {
      if (!value || seen.has(value)) return false;
      seen.add(value);
      return true;
    });
}

function isInlineBoardImage(url = '') {
  return /^data:image\//i.test(String(url || ''));
}

function boardStoredImageUrls(item = {}) {
  return uniqueBoardStrings([
    ...(Array.isArray(item?.imageUrls) ? item.imageUrls : []),
    item?.imageUrl || ''
  ]);
}

function boardStoredImagePaths(item = {}) {
  return uniqueBoardStrings([
    ...(Array.isArray(item?.imagePaths) ? item.imagePaths : []),
    item?.imagePath || ''
  ]);
}

function applyBoardImagesToPayload(payload, urls = [], paths = []) {
  const nextUrls = uniqueBoardStrings(urls);
  const nextPaths = uniqueBoardStrings(paths);
  payload.imageUrls = nextUrls;
  payload.imageUrl = nextUrls[0] && !isInlineBoardImage(nextUrls[0]) ? nextUrls[0] : '';
  payload.imagePaths = nextPaths;
  payload.imagePath = nextPaths[0] || '';
  return payload;
}

function boardPayloadWithoutImages(payload = {}) {
  return { ...payload, imageUrl: '', imageUrls: [], imagePath: '', imagePaths: [] };
}

function boardImageTargetChars(count = 1, attempt = 0) {
  const imageCount = Math.max(1, Number(count || 1));
  const penalty = Math.max(0, Number(attempt || 0)) * 45 * 1024;
  const base = imageCount <= 1 ? 620 * 1024 : imageCount === 2 ? 280 * 1024 : imageCount <= 4 ? 170 * 1024 : 110 * 1024;
  return Math.max(45 * 1024, base - penalty);
}

async function dataUrlToImageFile(dataUrl = '', name = 'board-image.jpg') {
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  return new File([blob], name, { type: blob.type || 'image/jpeg' });
}

function collectPendingBoardFiles() {
  const fromState = Array.isArray(state.pendingBoardFiles) ? state.pendingBoardFiles : [];
  const fromInput = Array.from(elements.boardImageInput?.files || []);
  const source = fromState.length ? fromState : fromInput;
  const seen = new Set();
  return source
    .filter((file) => file && typeof file === 'object')
    .filter((file) => !file.type || String(file.type).startsWith('image/'))
    .filter((file) => {
      const key = `${file.name || ''}:${file.size || 0}:${file.lastModified || 0}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

async function buildCompressedBoardImages(pendingFiles, payload) {
  const files = Array.isArray(pendingFiles) ? pendingFiles.filter(Boolean) : [];
  if (!files.length) return { urls: [], paths: [] };
  const baseSize = firestoreDocumentApproxSize(boardPayloadWithoutImages(payload));
  const totalBudgets = [860 * 1024, 720 * 1024, 560 * 1024, 430 * 1024];
  let lastError = null;
  for (let attempt = 0; attempt < totalBudgets.length; attempt += 1) {
    const safeTotalChars = Math.max(60 * 1024, totalBudgets[attempt] - baseSize);
    const perImageChars = Math.max(42 * 1024, Math.min(boardImageTargetChars(files.length, attempt), Math.floor(safeTotalChars / files.length) - 4096));
    try {
      const uploads = [];
      for (let index = 0; index < files.length; index += 1) {
        const retryLabel = attempt ? ` 재압축 ${attempt + 1}` : '';
        showNotice(`게시글 이미지 압축 중입니다${retryLabel}. (${index + 1}/${files.length})`, 'info');
        const upload = await uploadBoardImage(files[index], {
          imageCount: files.length,
          maxDataUrlChars: perImageChars,
          compressTimeoutMs: 70000
        });
        if (!upload?.imageUrl) throw new Error('이미지 URL을 생성하지 못했습니다.');
        uploads.push(upload);
      }
      const urls = uploads.map((upload) => upload.imageUrl).filter(Boolean);
      const paths = uploads.map((upload) => upload.imagePath).filter(Boolean);
      if (urls.length !== files.length) throw new Error('선택한 이미지 중 일부를 저장하지 못했습니다.');
      const testPayload = applyBoardImagesToPayload({ ...payload }, urls, paths);
      if (firestoreDocumentApproxSize(testPayload) <= 900000) return { urls, paths };
      lastError = new Error('maximum document size exceeded');
    } catch (error) {
      lastError = error;
      if (!/maximum document size|too.*large|용량/i.test(String(error?.message || '')) && attempt === totalBudgets.length - 1) throw error;
    }
  }
  throw lastError || new Error('maximum document size exceeded');
}

async function prepareExistingBoardImagesForSave(urls = [], payload = {}) {
  const original = uniqueBoardStrings(urls);
  if (!original.length) return [];
  const next = [];
  for (let index = 0; index < original.length; index += 1) {
    const url = original[index];
    if (!isInlineBoardImage(url)) {
      next.push(url);
      continue;
    }
    const needsCompression = url.length > boardImageTargetChars(original.length, 0) || firestoreDocumentApproxSize({ ...payload, imageUrl: '', imageUrls: original }) > 900000;
    if (!needsCompression) {
      next.push(url);
      continue;
    }
    showNotice(`기존 게시글 이미지 재압축 중입니다. (${index + 1}/${original.length})`, 'info');
    const file = await dataUrlToImageFile(url, `board-existing-${index + 1}.jpg`);
    const upload = await uploadBoardImage(file, {
      imageCount: original.length,
      maxDataUrlChars: boardImageTargetChars(original.length, 1),
      compressTimeoutMs: 70000
    });
    if (upload?.imageUrl) next.push(upload.imageUrl);
  }
  return uniqueBoardStrings(next);
}

function updateBoardImageLabel() {
  if (!elements.boardImageFileName) return;
  if (Array.isArray(state.pendingBoardFiles) && state.pendingBoardFiles.length) {
    elements.boardImageFileName.textContent = state.pendingBoardFiles.length === 1
      ? state.pendingBoardFiles[0].name
      : `${state.pendingBoardFiles.length}개 파일 선택`;
    return;
  }
  const existing = boardStoredImageUrls(state.editingBoard);
  if (existing.length) {
    elements.boardImageFileName.textContent = existing.length === 1 ? '기존 이미지 1장' : `기존 이미지 ${existing.length}장`;
    return;
  }
  elements.boardImageFileName.textContent = '선택된 파일 없음';
}
function onBoardImageChange(event) {
  const files = Array.from(event.currentTarget.files || []);
  state.pendingBoardFiles = files;
  state.boardImageRemoved = false;
  revokeBoardPreviewUrls();
  state.pendingBoardPreviews = files.map((file) => URL.createObjectURL(file));
  updateBoardImageLabel();
  renderBoardImagePreview();
}
function removeBoardImageAt(index) {
  if (Number.isNaN(Number(index))) return;
  const i = Number(index);
  markFormDirty(elements.boardForm);
  if (Array.isArray(state.pendingBoardFiles) && state.pendingBoardFiles.length) {
    state.pendingBoardFiles = state.pendingBoardFiles.filter((_, idx) => idx !== i);
    if (Array.isArray(state.pendingBoardPreviews) && state.pendingBoardPreviews[i]) {
      try { URL.revokeObjectURL(state.pendingBoardPreviews[i]); } catch {}
    }
    state.pendingBoardPreviews = (state.pendingBoardPreviews || []).filter((_, idx) => idx !== i);
    if (!state.pendingBoardFiles.length && elements.boardImageInput) elements.boardImageInput.value = '';
    updateBoardImageLabel();
    renderBoardImagePreview();
    return;
  }
  const existing = boardStoredImageUrls(state.editingBoard);
  const next = existing.filter((_, idx) => idx !== i);
  if (state.editingBoard) {
    state.editingBoard.imageUrls = next;
    state.editingBoard.imageUrl = next[0] && !isInlineBoardImage(next[0]) ? next[0] : '';
    if (!next.length) { state.editingBoard.imagePath = ''; state.editingBoard.imagePaths = []; }
  }
  state.boardImageRemoved = next.length === 0;
  updateBoardImageLabel();
  renderBoardImagePreview();
}
function clearBoardImage() {
  markFormDirty(elements.boardForm);
  state.pendingBoardFiles = [];
  state.boardImageRemoved = true;
  revokeBoardPreviewUrls();
  state.pendingBoardPreviews = [];
  updateBoardImageLabel();
  if (elements.boardImageInput) elements.boardImageInput.value = '';
  if (state.editingBoard) {
    state.editingBoard.imageUrl = '';
    state.editingBoard.imageUrls = [];
    state.editingBoard.imagePath = '';
    state.editingBoard.imagePaths = [];
  }
  updateBoardImageLabel();
  renderBoardImagePreview();
}
function renderBoardImagePreview() {
  if (!elements.boardImagePreview) return;
  const previewUrls = Array.isArray(state.pendingBoardPreviews) && state.pendingBoardPreviews.length
    ? state.pendingBoardPreviews
    : boardStoredImageUrls(state.editingBoard);
  elements.boardImagePreview.classList.toggle('is-empty', previewUrls.length === 0);
  if (elements.boardImageRemove) elements.boardImageRemove.disabled = previewUrls.length === 0;
  if (!previewUrls.length) {
    elements.boardImagePreview.innerHTML = '<span>이미지를 선택하면 미리보기가 표시됩니다.</span>';
    addAttachmentMenu(elements.boardImagePreview, { name: '첨부 이미지', input: elements.boardImageInput });
    updateBoardImageLabel();
    return;
  }
  elements.boardImagePreview.oncontextmenu = null;
  const names = Array.isArray(state.pendingBoardFiles) && state.pendingBoardFiles.length
    ? state.pendingBoardFiles.map((file) => file.name)
    : previewUrls.map((_, index) => `이미지 ${index + 1}`);
  const gridClass = previewUrls.length > 1 ? ' is-multi' : '';
  elements.boardImagePreview.innerHTML = `<div class="photo-preview-grid${gridClass}">` + previewUrls.map((url, index) => `<figure class="photo-preview-grid__item"><button type="button" class="chrome-icon photo-preview-grid__remove" data-board-preview-remove="${index}" aria-label="이미지 ${index + 1} 삭제"><i class="ph ph-x" aria-hidden="true"></i></button><img src="${escapeHTML(rootAsset(url, root))}" alt="preview ${index + 1}"><figcaption class="photo-preview-grid__caption">${escapeHTML(names[index] || `이미지 ${index + 1}`)}</figcaption></figure>`).join('') + `</div>`;
  elements.boardImagePreview.querySelectorAll('figure').forEach((figure, index) => {
    addAttachmentMenu(figure, {
      name: names[index] || `이미지 ${index + 1}`, file: state.pendingBoardFiles[index],
      remove: () => {
        removeBoardImageAt(index);
        const triggers = elements.boardImagePreview.querySelectorAll('.attachment-menu-trigger');
        triggers[Math.min(index, triggers.length - 1)]?.focus();
      }
    });
  });
  updateBoardImageLabel();
}

function resetMemberForm() {
  state.memberPublicationQuery = '';
  elements.memberForm?.reset();
  state.editingMember = null;
  state.pendingMemberFile = null;
  if (state.pendingMemberPreview) URL.revokeObjectURL(state.pendingMemberPreview);
  state.pendingMemberPreview = '';
  state.memberPhotoRemoved = false;
  if (elements.memberTitle) elements.memberTitle.textContent = '멤버 추가';
  if (elements.memberPhotoInput) elements.memberPhotoInput.value = '';
  updateFileInputLabel(elements.memberPhotoInput, elements.memberPhotoFileName);
  renderMemberPhotoPreview();
  renderMemberPublicationPicker([]);
  renderMemberProjectPicker([]);
  renderMemberCourseSchedule([]);
  renderMemberExperienceRows([]);
  updateMemberEducationVisibility();
  renderProjectLeadOptions();
  setMemberEditorTab('basic');
  markFormClean(elements.memberForm);
}
function resetProjectForm() {
  elements.projectForm?.reset();
  state.editingProject = null;
  state.pendingProjectFile = null;
  if (state.pendingProjectPreview) URL.revokeObjectURL(state.pendingProjectPreview);
  state.pendingProjectPreview = '';
  if (elements.projectTitle) elements.projectTitle.textContent = '과제 추가';
  renderProjectFigurePreview();
  renderProjectLeadOptions();
  markFormClean(elements.projectForm);
}
function resetPublicationForm() {
  elements.publicationForm?.reset();
  state.editingPublication = null;
  state.publicationMemberQuery = '';
  if (elements.publicationTitle) elements.publicationTitle.textContent = '논문 추가';
  renderPublicationMemberPicker([]);
  markFormClean(elements.publicationForm);
}
function resetBoardForm() {
  elements.boardForm?.reset();
  state.editingBoard = null;
  updateFileInputLabel(elements.boardImageInput, elements.boardImageFileName);
  state.pendingBoardFiles = [];
  revokeBoardPreviewUrls();
  state.pendingBoardPreviews = [];
  state.boardImageRemoved = false;
  if (elements.boardTitle) elements.boardTitle.textContent = '게시판 추가';
  renderBoardImagePreview();
  markFormClean(elements.boardForm);
}

async function handleMemberSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const bachelorsSchoolKr = String(formData.get('bachelorsSchoolKr') || '').trim();
  const bachelorsSchoolEn = String(formData.get('bachelorsSchoolEn') || '').trim();
  const bachelorsMajorKr = String(formData.get('bachelorsMajorKr') || '').trim();
  const bachelorsMajorEn = String(formData.get('bachelorsMajorEn') || '').trim();
  const mastersSchoolKr = String(formData.get('mastersSchoolKr') || '').trim();
  const mastersSchoolEn = String(formData.get('mastersSchoolEn') || '').trim();
  const mastersMajorKr = String(formData.get('mastersMajorKr') || '').trim();
  const mastersMajorEn = String(formData.get('mastersMajorEn') || '').trim();
  const doctoralSchoolKr = String(formData.get('doctoralSchoolKr') || '').trim();
  const doctoralSchoolEn = String(formData.get('doctoralSchoolEn') || '').trim();
  const doctoralMajorKr = String(formData.get('doctoralMajorKr') || '').trim();
  const doctoralMajorEn = String(formData.get('doctoralMajorEn') || '').trim();
  const nameKr = String(formData.get('nameKr') || '').trim();
  const nameEn = formatEnglishName(String(formData.get('nameEn') || '').trim());
  const bioKr = String(formData.get('bioKr') || '').trim();
  const bioEn = String(formData.get('bioEn') || '').trim();
  const researchInterestKr = String(formData.get('researchInterestKr') || '').trim();
  const researchInterestEn = String(formData.get('researchInterestEn') || '').trim();
  const currentPositionKr = String(formData.get('currentPositionKr') || '').trim();
  const currentPositionEn = String(formData.get('currentPositionEn') || '').trim();
  const experienceEntries = collectMemberExperienceEntries();
  let memberGroup = String(formData.get('group') || 'graduateStudent');
  let memberCourse = String(formData.get('course') || 'ms');
  let memberStatus = String(formData.get('status') || 'enrolled');
  if (memberGroup === 'alumni') {
    memberStatus = 'alumni';
    if (!['phd', 'ms'].includes(memberCourse)) memberCourse = 'ms';
  }
  const payload = {
    nameKr,
    nameEn,
    name: nameKr || nameEn || '',
    group: memberGroup,
    track: String(formData.get('track') || 'none'),
    course: memberCourse,
    email: String(formData.get('email') || '').trim(),
    bioKr,
    bioEn,
    bio: firstFilledValue(bioKr, bioEn),
    education: state.editingMember?.education || '',
    experienceEntries,
    experienceKr: '',
    experienceEn: '',
    experience: '',
    researchInterestKr,
    researchInterestEn,
    researchInterest: firstFilledValue(researchInterestKr, researchInterestEn),
    bachelorsSchoolKr,
    bachelorsSchoolEn,
    bachelorsMajorKr,
    bachelorsMajorEn,
    mastersSchoolKr,
    mastersSchoolEn,
    mastersMajorKr,
    mastersMajorEn,
    doctoralSchoolKr,
    doctoralSchoolEn,
    doctoralMajorKr,
    doctoralMajorEn,
    bachelorsSchool: firstFilledValue(bachelorsSchoolEn, bachelorsSchoolKr),
    bachelorsMajor: firstFilledValue(bachelorsMajorEn, bachelorsMajorKr),
    mastersSchool: firstFilledValue(mastersSchoolEn, mastersSchoolKr),
    mastersMajor: firstFilledValue(mastersMajorEn, mastersMajorKr),
    doctoralSchool: firstFilledValue(doctoralSchoolEn, doctoralSchoolKr),
    doctoralMajor: firstFilledValue(doctoralMajorEn, doctoralMajorKr),
    coursesInfo: String(formData.get('coursesInfo') || '').trim(),
    courseSchedule: collectMemberCourseSchedule(),
    projectLinks: collectMemberProjectLinks(),
    relatedProjects: '',
    publicationLinks: collectMemberPublicationLinks(),
    authorshipNote: '',
    currentPositionKr,
    currentPositionEn,
    currentPosition: firstFilledValue(currentPositionKr, currentPositionEn),
    status: memberStatus,
    graduationYear: String(formData.get('graduationYear') || '').trim(),
    startYear: String(formData.get('startYear') || '').trim(),
    startSemester: String(formData.get('startSemester') || '').trim(),
    enrolledGroup: state.editingMember?.enrolledGroup || '',
    enrolledCourse: state.editingMember?.enrolledCourse || '',
    enrolledTrack: state.editingMember?.enrolledTrack || '',
    sortOrder: state.editingMember?.sortOrder ?? 999,
    photoUrl: state.editingMember?.photoUrl || '',
    photoPath: state.editingMember?.photoPath || '',
    photoRemoved: state.memberPhotoRemoved
  };
  payload.education = buildEducationLines(payload) || state.editingMember?.education || '';
  payload.experienceKr = buildExperienceText(payload.experienceEntries, 'kr');
  payload.experienceEn = buildExperienceText(payload.experienceEntries, 'en');
  payload.experience = firstFilledValue(payload.experienceKr, payload.experienceEn);
  payload.authorshipNote = qs('#member-publication-picker')?.dataset.ready === 'true'
    ? publicationLinksSummary(payload.publicationLinks) : state.editingMember?.authorshipNote || publicationLinksSummary(payload.publicationLinks);
  payload.relatedProjects = elements.memberProjectPicker?.dataset.ready === 'true'
    ? memberProjectLinksSummary(payload.projectLinks) : state.editingMember?.relatedProjects || memberProjectLinksSummary(payload.projectLinks);
  if (!(payload.group === 'pi' || payload.course === 'professor')) {
    payload.courseSchedule = [];
    payload.coursesInfo = '';
  }
  if (!memberProjectSectionVisible(payload.group, payload.course, payload.status)) {
    payload.projectLinks = [];
    payload.relatedProjects = '';
  }
  if (!payload.nameKr && !payload.nameEn && !payload.name) return showNotice('이름을 입력해주세요.', 'warning');
  if (form.dataset.busy === 'true') return;
  setFormBusy(form, true);
  showNotice(state.pendingMemberFile ? '멤버 사진을 업로드하고 저장하는 중입니다.' : '멤버 정보를 저장하는 중입니다.', 'info');
  try {
    if (state.pendingMemberFile) {
      const upload = await uploadMemberPhoto(state.pendingMemberFile);
      if (state.editingMember?.photoPath && state.editingMember.photoPath !== upload.photoPath) {
        try { await deleteStoragePath(state.editingMember.photoPath); } catch {}
      }
      payload.photoUrl = upload.photoUrl;
      payload.photoPath = upload.photoPath;
      payload.photoRemoved = false;
    } else if (state.memberPhotoRemoved) {
      if (state.editingMember?.photoPath) {
        try { await deleteStoragePath(state.editingMember.photoPath); } catch {}
      }
      payload.photoUrl = '';
      payload.photoPath = '';
    }
    if (payload.status !== 'alumni') {
      payload.graduationYear = '';
      payload.enrolledGroup = payload.group;
      payload.enrolledCourse = payload.course;
      payload.enrolledTrack = payload.track;
    } else {
      payload.enrolledGroup = payload.enrolledGroup && payload.enrolledGroup !== 'alumni' ? payload.enrolledGroup : 'graduateStudent';
      payload.enrolledCourse = payload.enrolledCourse && payload.enrolledCourse !== 'alumni' ? payload.enrolledCourse : payload.course;
      payload.enrolledTrack = payload.enrolledTrack || payload.track;
    }
    const id = await saveDocument(COLLECTIONS.members, state.editingMember?.id || null, payload);
    state.members = activeItems(sortMembers(mergeMembers(state.members, [{ ...payload, id, updatedAt: new Date().toISOString() }])));
    state.memberFilter = memberFilterFor(payload);
    renderMembersList();
    renderProjectLeadOptions();
    renderSummary();
    showNotice('멤버 정보가 저장되었습니다.', 'success');
    resetMemberForm();
    closeEditor('member');
    state.memberPhotoRemoved = false;
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '멤버 저장에 실패했습니다.'), 'danger');
  } finally {
    setFormBusy(form, false);
  }
}

function extractYearFromPeriod(period = '') {
  const years = String(period || '').match(/(?:19|20)\d{2}/g);
  return years?.length ? years[years.length - 1] : '';
}

async function handleProjectSubmit(event) {
  event.preventDefault();
  if (!requireEditorMembers()) return;
  const form = event.currentTarget;
  const formData = new FormData(form);
  const period = normalizeProjectPeriod(String(formData.get('period') || '').trim());
  const titleKr = String(formData.get('titleKr') || '').trim();
  const titleEn = String(formData.get('titleEn') || '').trim();
  const descriptionKr = String(formData.get('descriptionKr') || '').trim();
  const descriptionEn = String(formData.get('descriptionEn') || '').trim();
  const investigatorValue = String(formData.get('principalInvestigator') || '').trim();
  const selectedMember = state.members.find((member) => member.id === investigatorValue) || findMemberByAnyName(investigatorValue);
  const payload = {
    titleKr,
    titleEn,
    title: titleEn || titleKr,
    descriptionKr,
    descriptionEn,
    description: descriptionEn || descriptionKr,
    status: String(formData.get('status') || 'ongoing'),
    period,
    year: extractYearFromPeriod(period),
    leadRole: String(formData.get('leadRole') || 'leadInstitutionInvestigator').trim(),
    principalInvestigatorId: selectedMember?.id || '',
    principalInvestigator: selectedMember ? memberDisplayName(selectedMember) : investigatorValue,
    principalInvestigatorKr: selectedMember?.nameKr || (investigatorValue ? state.editingProject?.principalInvestigatorKr || '' : ''),
    principalInvestigatorEn: selectedMember?.nameEn || (investigatorValue ? state.editingProject?.principalInvestigatorEn || '' : ''),
    coResearchers: '',
    figureUrl: state.editingProject?.figureUrl || '',
    figurePath: state.editingProject?.figurePath || '',
    figureAspect: state.editingProject?.figureAspect || '16:9',
    tagsKr: String(formData.get('tagsKr') || '').split(',').map((tag) => tag.trim()).filter(Boolean),
    tagsEn: String(formData.get('tagsEn') || '').split(',').map((tag) => tag.trim()).filter(Boolean),
    tags: String(formData.get('tagsKr') || formData.get('tagsEn') || '').split(',').map((tag) => tag.trim()).filter(Boolean),
    sortOrder: state.editingProject?.sortOrder ?? 999
  };
  if (!payload.titleKr && !payload.titleEn) return showNotice('과제 제목을 입력해주세요.', 'warning');
  if (form.dataset.busy === 'true') return;
  setFormBusy(form, true);
  showNotice('과제 정보를 저장하는 중입니다.', 'info');
  try {
    const id = await saveDocument(COLLECTIONS.projects, state.editingProject?.id || null, payload);
    state.projects = activeItems(sortProjects(mergeProjects(state.projects, [{ ...payload, id, updatedAt: new Date().toISOString() }])));
    renderProjectsList();
    renderSummary();
    showNotice('과제 정보가 저장되었습니다.', 'success');
    resetProjectForm();
    closeEditor('project');
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '과제 저장에 실패했습니다.'), 'danger');
  } finally {
    setFormBusy(form, false);
  }
}

async function handlePublicationSubmit(event) {
  event.preventDefault();
  if (!requireEditorMembers()) return;
  const form = event.currentTarget;
  const formData = new FormData(form);
  const payload = {
    title: String(formData.get('title') || '').trim(),
    authors: String(formData.get('authors') || '').trim(),
    journal: String(formData.get('journal') || '').trim(),
    year: String(formData.get('year') || '').trim(),
    month: String(formData.get('month') || '').trim().padStart(2, '0'),
    doi: normalizeDoiInput(String(formData.get('doi') || '').trim()),
    url: '',
    abstract: String(formData.get('abstract') || '').trim(),
    indexing: publicationIndexingLabel(String(formData.get('indexing') || '').trim(), 'kr'),
    sortOrder: state.editingPublication?.sortOrder ?? 999
  };
  const linkedMembers = collectPublicationMemberLinks();
  if (!payload.title) return showNotice('논문 제목을 입력해주세요.', 'warning');
  if (form.dataset.busy === 'true') return;
  setFormBusy(form, true);
  showNotice('논문 정보를 저장하는 중입니다.', 'info');
  try {
    const id = await saveDocument(COLLECTIONS.publications, state.editingPublication?.id || null, payload);
    const savedPublication = { ...payload, id, updatedAt: new Date().toISOString() };
    await syncPublicationLinksToMembers(savedPublication, linkedMembers);
    state.publications = activeItems(sortPublications(mergePublications(state.publications, [savedPublication])));
    renderMembersList();
    renderPublicationsList();
    renderSummary();
    showNotice('논문 정보가 저장되었습니다.', 'success');
    resetPublicationForm();
    closeEditor('publication');
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '논문 저장에 실패했습니다.'), 'danger');
  } finally {
    setFormBusy(form, false);
  }
}

async function handleBoardSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  let payload = {
    category: normalizeBoardCategory(String(formData.get('category') || 'other')),
    title: String(formData.get('title') || '').trim(),
    description: String(formData.get('description') || '').trim(),
    linkUrl: String(formData.get('linkUrl') || '').trim(),
    youtubeUrl: String(formData.get('youtubeUrl') || '').trim(),
    imageUrl: '',
    imageUrls: boardStoredImageUrls(state.editingBoard),
    imagePath: '',
    imagePaths: boardStoredImagePaths(state.editingBoard),
    date: String(formData.get('date') || '').trim(),
    deleted: false,
    deletedAt: '',
    purgeAfterAt: '',
    trashExpired: false
  };
  if (!payload.title) return showNotice('게시판 제목을 입력해주세요.', 'warning');
  if (form.dataset.busy === 'true') return;
  setFormBusy(form, true, state.pendingBoardFiles.length ? '업로드 중…' : '저장 중…');
  try {
    const pendingFiles = collectPendingBoardFiles();
    if (pendingFiles.length) {
      const { urls, paths } = await buildCompressedBoardImages(pendingFiles, payload);
      payload = applyBoardImagesToPayload(payload, urls, paths);
    } else if (state.boardImageRemoved) {
      payload = applyBoardImagesToPayload(payload, [], []);
    } else if (payload.imageUrls.length) {
      const existingUrls = await prepareExistingBoardImagesForSave(payload.imageUrls, payload);
      payload = applyBoardImagesToPayload(payload, existingUrls, payload.imagePaths);
    }

    const approxSize = firestoreDocumentApproxSize(payload);
    if (approxSize > 900000) {
      throw new Error('maximum document size exceeded');
    }

    showNotice('게시글을 저장하는 중입니다.', 'info');
    const editingId = state.editingBoard?.id || null;
    const id = await withAdminTimeout(
      saveDocument(COLLECTIONS.board, editingId, payload),
      45000,
      'Firestore 저장 시간이 초과되었습니다. 네트워크 상태를 확인한 뒤 다시 시도해주세요.'
    );
    const saved = { ...payload, id, updatedAt: new Date().toISOString(), deleted: false };
    state.board = activeItems(sortBoardPosts(useLiveAdminData ? [saved, ...state.board.filter((item) => item.id !== id)] : mergeBoardPosts(state.board, [saved])));
    resetBoardForm();
    closeEditor('board');
    if (elements.boardEditorCard) { elements.boardEditorCard.hidden = true; elements.boardEditorCard.classList.remove('is-open'); }
    state.openEditorKind = '';
    document.body.classList.remove('modal-open');
    renderBoardList();
    renderSummary();
    showNotice('게시글이 저장되었습니다.', 'success');
  } catch (error) {
    console.error(error);
    const message = /document.*too.*large|maximum document size|too many bytes|1\s*MiB/i.test(error?.message || '')
      ? 'Firestore 문서 용량 제한에 걸렸습니다. 이미지를 자동 압축했지만 아직 큽니다. 이미지 수를 줄이거나 더 작은 사진으로 다시 시도해주세요.'
      : adminErrorMessage(error, '게시글 저장에 실패했습니다.');
    showNotice(message, 'danger');
  } finally {
    setFormBusy(form, false);
  }
}

function renderAllLists() {
  renderPatentsList();
  renderMembersList();
  renderProjectsList();
  renderPublicationsList();
  renderBoardList();
  renderTrashList();
  renderSummary();
  renderMemberPhotoPreview();
  renderProjectFigurePreview();
  renderBoardImagePreview();
}

function renderMemberFilterTabs() {
  const filters = [
    ['all', '전체'],
    ['pi', '지도교수'],
    ['research', '연구교수 · 박사후연구원'],
    ['phd', '박사과정'],
    ['ms', '석사과정'],
    ['undergrad', '학부연구생'],
    ['alumni', '졸업생']
  ];
  state.memberFilter = renderFilterSegments(elements.memberFilterTabs, 'member', filters, state.memberFilter);
}

function memberItemMarkup(member) {
  const showStatusBadge = !['pi', 'researchProfessor'].includes(member.group);
  const detailBits = [
    memberGroupLabel(member.group, 'kr'),
    (member.group === 'graduateStudent' || member.status === 'alumni') && ['phd', 'ms'].includes(member.course) ? `${memberCourseLabel(member.course, 'kr')}${member.status === 'alumni' ? ' 졸업' : ''}` : '',
    member.track && member.track !== 'none' ? memberTrackLabel(member.track, 'kr') : '',
    memberYearLabel(member, 'kr')
  ].filter(Boolean).join(' · ');
  return `
    <article class="admin-item-card admin-item-card--member">
      ${adminRecordMenuButton('member', member.id, memberDisplayName(member, 'kr'))}
      <div class="admin-item-main">
        <div class="admin-member-visual">
          <div class="admin-item-thumb">${member.photoUrl ? `<img src="${escapeHTML(rootAsset(member.photoUrl, root))}" alt="${escapeHTML(member.name)}">` : `<span>${escapeHTML(getInitials(member.name))}</span>`}</div>
          ${showStatusBadge ? `<span class="status-badge ${member.status === 'alumni' ? 'is-alumni' : ''}">${escapeHTML(memberStatusLabel(member, 'kr'))}</span>` : ''}
        </div>
        <div class="admin-item-content">
          <div class="card-topline">
            <strong>${escapeHTML(memberDisplayName(member, 'kr'))}</strong>${member.nameEn ? `<small class=\"muted\">${escapeHTML(memberDisplayName(member, 'en'))}</small>` : ''}
          </div>
          ${detailBits ? `<p class="muted">${escapeHTML(detailBits)}</p>` : ''}
          ${localizedMemberText(member, 'currentPosition', 'kr') ? `<p>${escapeHTML(localizedMemberText(member, 'currentPosition', 'kr'))}</p>` : ''}
        </div>
      </div>
    </article>
  `;
}


function renderMembersList() {
  if (!elements.memberList) return;
  if (renderCollectionReadState('members')) return;
  renderMemberFilterTabs();
  const matched = state.members.filter((item) => matchesSearch(state.memberQuery, ...memberProjectSearchValues(item)));
  const enrolled = matched.filter((item) => item.status !== 'alumni');
  const alumni = matched.filter((item) => item.status === 'alumni');
  let sections = [];
  elements.memberPagination.innerHTML = '';
  if (state.memberQuery && !matched.length) {
    elements.memberList.innerHTML = emptyAdmin(`“${state.memberQuery}” 검색 결과가 없습니다. 이름 또는 소속을 다시 확인해주세요.`);
    return;
  }

  if (state.memberFilter === 'all') {
    const piItems = enrolled.filter((item) => item.group === 'pi');
    const researchItems = enrolled.filter((item) => item.group === 'researchProfessor');
    const phdFull = enrolled.filter((item) => item.group === 'graduateStudent' && item.course === 'phd' && item.track === 'fullTime');
    const phdPart = enrolled.filter((item) => item.group === 'graduateStudent' && item.course === 'phd' && item.track === 'partTime');
    const msFull = enrolled.filter((item) => item.group === 'graduateStudent' && item.course === 'ms' && item.track === 'fullTime');
    const msPart = enrolled.filter((item) => item.group === 'graduateStudent' && item.course === 'ms' && item.track === 'partTime');
    const undergradItems = enrolled.filter((item) => item.group === 'studentResearcher');
    const alumniGroups = Object.entries(groupBy(alumni, (item) => item.graduationYear || '이전')).sort((a, b) => numericYearSort(b[0]) - numericYearSort(a[0]));
    sections = [
      adminMemberSection(`지도교수 (${piItems.length})`, piItems),
      adminMemberSection(`연구교수 · 박사후연구원 (${researchItems.length})`, researchItems),
      adminMemberSection(`박사과정 · 풀타임 (${phdFull.length})`, phdFull),
      adminMemberSection(`박사과정 · 파트타임 (${phdPart.length})`, phdPart),
      adminMemberSection(`석사과정 · 풀타임 (${msFull.length})`, msFull),
      adminMemberSection(`석사과정 · 파트타임 (${msPart.length})`, msPart),
      adminMemberSection(`학부연구생 (${undergradItems.length})`, undergradItems),
      ...alumniGroups.map(([year, items]) => adminMemberSection(`${year} (${items.length})`, items))
    ];
  } else if (state.memberFilter === 'pi') {
    const all = enrolled.filter((item) => item.group === 'pi');
    const pageData = paginateItems(all, state.memberPage);
    state.memberPage = pageData.page;
    sections.push(adminMemberSection(`지도교수 (${all.length})`, pageData.items));
    elements.memberPagination.innerHTML = paginationMarkup('member', pageData.page, pageData.pages);
  } else if (state.memberFilter === 'research') {
    const all = enrolled.filter((item) => item.group === 'researchProfessor');
    const pageData = paginateItems(all, state.memberPage);
    state.memberPage = pageData.page;
    sections.push(adminMemberSection(`연구교수 · 박사후연구원 (${all.length})`, pageData.items));
    elements.memberPagination.innerHTML = paginationMarkup('member', pageData.page, pageData.pages);
  } else if (state.memberFilter === 'phd') {
    const all = enrolled.filter((item) => item.group === 'graduateStudent' && item.course === 'phd');
    const pageData = paginateItems(all, state.memberPage);
    state.memberPage = pageData.page;
    const full = pageData.items.filter((item) => item.track === 'fullTime');
    const part = pageData.items.filter((item) => item.track === 'partTime');
    sections.push(adminMemberSection('박사과정 · 풀타임', full));
    sections.push(adminMemberSection('박사과정 · 파트타임', part));
    elements.memberPagination.innerHTML = paginationMarkup('member', pageData.page, pageData.pages);
  } else if (state.memberFilter === 'ms') {
    const all = enrolled.filter((item) => item.group === 'graduateStudent' && item.course === 'ms');
    const pageData = paginateItems(all, state.memberPage);
    state.memberPage = pageData.page;
    const full = pageData.items.filter((item) => item.track === 'fullTime');
    const part = pageData.items.filter((item) => item.track === 'partTime');
    sections.push(adminMemberSection('석사과정 · 풀타임', full));
    sections.push(adminMemberSection('석사과정 · 파트타임', part));
    elements.memberPagination.innerHTML = paginationMarkup('member', pageData.page, pageData.pages);
  } else if (state.memberFilter === 'undergrad') {
    const all = enrolled.filter((item) => item.group === 'studentResearcher');
    const pageData = paginateItems(all, state.memberPage);
    state.memberPage = pageData.page;
    sections.push(adminMemberSection(`학부연구생 (${all.length})`, pageData.items));
    elements.memberPagination.innerHTML = paginationMarkup('member', pageData.page, pageData.pages);
  } else if (state.memberFilter === 'alumni') {
    const pageData = paginateItems(alumni, state.memberPage);
    state.memberPage = pageData.page;
    const grouped = Object.entries(groupBy(pageData.items, (item) => item.graduationYear || '이전')).sort((a, b) => numericYearSort(b[0]) - numericYearSort(a[0]));
    sections = grouped.map(([year, items]) => adminMemberSection(`${year} (${items.length})`, items));
    elements.memberPagination.innerHTML = paginationMarkup('member', pageData.page, pageData.pages);
  }
  elements.memberList.innerHTML = sections.join('');
  bindPagination(elements.memberPagination, 'memberPage');
}

function renderProjectFilterTabs() {
  const years = [...new Set(state.projects.filter((item) => item.status === 'completed').map((item) => item.year).filter(Boolean))].sort((a, b) => Number(b) - Number(a));
  const filters = [['all', '전체'], ['ongoing', '진행중'], ...years.map((year) => [year, `${year}`])];
  state.projectFilter = renderFilterSegments(elements.projectFilterTabs, 'project', filters, state.projectFilter);
}

function projectItemMarkup(project) {
  return `
    <article class="admin-item-card admin-item-card--project">
      ${adminRecordMenuButton('project', project.id, localizedProjectTitle(project, 'kr'))}
      <div class="admin-item-main admin-item-main--single">
        <div class="admin-item-content">
          <div class="card-topline">
            <strong>${escapeHTML(localizedProjectTitle(project, 'kr'))}</strong>
            <span class="status-badge ${project.status === 'completed' ? 'is-alumni' : ''}">${escapeHTML(projectStatusLabel(project.status, 'kr'))}</span>
          </div>
          ${project.period ? `<p class="muted">기간 · ${escapeHTML(normalizeProjectPeriod(project.period))}</p>` : ''}
        </div>
      </div>
    </article>
  `;
}

function adminProjectSection(title, items = []) {
  const list = Array.isArray(items) ? items : [];
  const content = list.length
    ? `<div class="admin-compact-grid admin-compact-grid--2">${list.map(projectItemMarkup).join('')}</div>`
    : emptyAdmin('없음');
  return adminSection(title, content, 'admin-list-section--compact');
}

function renderProjectsList() {
  if (!elements.projectList) return;
  if (renderCollectionReadState('projects')) return;
  renderProjectFilterTabs();
  const filteredProjects = state.projects.filter((item) => matchesSearch(state.projectQuery, ...projectSearchValues(item)));
  if (state.projectQuery && !filteredProjects.length) {
    elements.projectList.innerHTML = emptyAdmin(`“${state.projectQuery}” 검색 결과가 없습니다. 제목, 설명 또는 연구자명을 다시 확인해주세요.`);
    elements.projectPagination.innerHTML = '';
    return;
  }
  const ongoing = filteredProjects.filter((item) => item.status === 'ongoing');
  const completed = filteredProjects.filter((item) => item.status === 'completed');
  let sections = [];
  if (state.projectFilter === 'all') {
    const all = [...ongoing, ...completed];
    const pageData = paginateItems(all, state.projectPage);
    state.projectPage = pageData.page;
    const ongoingPage = pageData.items.filter((item) => item.status === 'ongoing');
    const completedPage = pageData.items.filter((item) => item.status === 'completed');
    sections.push(adminProjectSection(`진행 중 (${ongoing.length})`, ongoingPage));
    const grouped = Object.entries(groupBy(completedPage, (item) => item.year || '이전')).sort((a, b) => numericYearSort(b[0]) - numericYearSort(a[0]));
    sections.push(...grouped.map(([year, items]) => adminProjectSection(`${year} (${items.length})`, items)));
    elements.projectPagination.innerHTML = paginationMarkup('project', pageData.page, pageData.pages);
  } else if (state.projectFilter === 'ongoing') {
    const pageData = paginateItems(ongoing, state.projectPage);
    state.projectPage = pageData.page;
    sections.push(adminProjectSection(`진행 중 (${ongoing.length})`, pageData.items));
    elements.projectPagination.innerHTML = paginationMarkup('project', pageData.page, pageData.pages);
  } else {
    const items = completed.filter((item) => String(item.year) === String(state.projectFilter));
    const pageData = paginateItems(items, state.projectPage);
    state.projectPage = pageData.page;
    sections.push(adminProjectSection(`${state.projectFilter} (${items.length})`, pageData.items));
    elements.projectPagination.innerHTML = paginationMarkup('project', pageData.page, pageData.pages);
  }
  elements.projectList.innerHTML = sections.join('');
  bindPagination(elements.projectPagination, 'projectPage');
}


function patentMembersAvailable() {
  return !useLiveAdminData || Boolean(state.collectionReads.get('members')?.hasData);
}

function initializePatentInventors(item = {}) {
  const members = patentMembersAvailable() ? state.members : [];
  const resolved = resolvePatentInventors(item, members);
  const fields = buildPatentInventorFields({}, members, item);
  state.patentInventorDraft = {
    memberIds: [...fields.inventorMemberIds],
    memberSnapshots: [...fields.inventorMembers],
    inventorOrder: fields.inventorOrder,
    lastFields: fields,
    editingExternalIndex: -1,
    legacyPending: resolved.legacy && !patentMembersAvailable(),
    externalTouched: false,
    orderTouched: false,
    renderKey: ''
  };
  state.patentInventorQuery = '';
  resetPatentExternalEditor();
  renderPatentInventorPicker();
}

function collectPatentInventors() {
  const draft = state.patentInventorDraft || { inventorOrder: [], memberSnapshots: [] };
  return buildPatentInventorFields({ orderedInventors: draft.inventorOrder },
    patentMembersAvailable() ? state.members : [], {
      ...state.editingPatent,
      ...draft.lastFields,
      inventorMembers: draft.memberSnapshots
    });
}

function updatePatentInventorPreview() {
  if (!elements.patentInventorPreview || !state.patentInventorDraft) return;
  const fields = collectPatentInventors();
  const draft = state.patentInventorDraft;
  draft.inventorOrder = fields.inventorOrder;
  draft.memberIds = fields.inventorMemberIds;
  draft.memberSnapshots = fields.inventorMembers;
  draft.lastFields = fields;
  elements.patentInventorPreview.textContent = [fields.inventorsKr && `국문: ${fields.inventorsKr}`, fields.inventorsEn && `영문: ${fields.inventorsEn}`].filter(Boolean).join('\n')
    || '발명자를 추가하면 국문·영문 표시를 미리 볼 수 있습니다.';
  renderPatentInventorOrder(fields.inventorOrder || []);
}

function renderPatentInventorOrder(items) {
  const container = elements.patentInventorOrder;
  if (!container) return;
  if (!items.length) {
    container.innerHTML = '<li class="patent-inventor-order__empty muted">아직 추가된 발명자가 없습니다. 위에서 멤버를 선택하거나 이름을 입력하세요.</li>';
    return;
  }
  container.innerHTML = items.map((item, index) => {
    const name = item.nameKr || item.nameEn || `저장된 멤버 (${item.memberId})`;
    const english = item.nameEn && item.nameEn !== name ? item.nameEn : '';
    return `<li class="patent-inventor-order__item"><span class="patent-inventor-order__number" aria-hidden="true">${index + 1}</span><span class="patent-inventor-order__name"><strong>${escapeHTML(name)}</strong>${english ? `<small class="muted" lang="en">${escapeHTML(english)}</small>` : ''}<small class="muted">${item.memberId ? '연구실 멤버' : '직접 입력'}</small></span><span class="patent-inventor-order__controls"><button type="button" class="small-button" data-patent-inventor-move="up" data-patent-inventor-index="${index}" aria-label="${escapeHTML(name)} 순서 위로" title="위로" ${index === 0 ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5m-6 6 6-6 6 6"/></svg></button><button type="button" class="small-button" data-patent-inventor-move="down" data-patent-inventor-index="${index}" aria-label="${escapeHTML(name)} 순서 아래로" title="아래로" ${index === items.length - 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 5v14m-6-6 6 6 6-6"/></svg></button>${!item.memberId ? `<button type="button" class="small-button" data-patent-inventor-action="edit" data-patent-inventor-index="${index}" aria-label="${escapeHTML(name)} 이름 수정" title="이름 수정"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15v5Z"/></svg></button>` : ''}<button type="button" class="small-button" data-patent-inventor-action="remove" data-patent-inventor-index="${index}" aria-label="${escapeHTML(name)} 발명자 제외" title="목록에서 제외"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 6 12 12M6 18 18 6"/></svg></button></span></li>`;
  }).join('');
}

function onPatentInventorReorder(event) {
  const button = event.target?.closest('[data-patent-inventor-move]');
  const draft = state.patentInventorDraft;
  if (!button || button.disabled || !draft) return;
  const direction = button.dataset.patentInventorMove;
  if (!['up', 'down'].includes(direction)) return;
  const items = collectPatentInventors().inventorOrder || [];
  const index = Number(button.dataset.patentInventorIndex);
  const next = index + (direction === 'up' ? -1 : 1);
  if (!Number.isInteger(index) || index < 0 || index >= items.length || next < 0 || next >= items.length) return;
  event.preventDefault();
  [items[index], items[next]] = [items[next], items[index]];
  if (draft.editingExternalIndex === index) draft.editingExternalIndex = next;
  else if (draft.editingExternalIndex === next) draft.editingExternalIndex = index;
  draft.inventorOrder = items;
  draft.orderTouched = true;
  markFormDirty(elements.patentForm);
  updatePatentInventorPreview();
  const focusDirection = next === 0 ? 'down' : next === items.length - 1 ? 'up' : direction;
  elements.patentInventorOrder?.querySelector(`[data-patent-inventor-index="${next}"][data-patent-inventor-move="${focusDirection}"]`)?.focus();
}

function readPatentExternalInventor() {
  const value = (name) => String(elements.patentForm.elements.namedItem(name)?.value || '').trim();
  const familyNameKr = value('externalFamilyNameKr');
  const givenNameKr = value('externalGivenNameKr');
  const familyNameEn = value('externalFamilyNameEn');
  const givenNameEn = value('externalGivenNameEn');
  const krParts = [familyNameKr, givenNameKr].filter(Boolean);
  const nameKr = krParts.join(krParts.every((part) => /^[\p{Script=Hangul}]+$/u.test(part)) ? '' : ' ');
  const nameEn = [givenNameEn, familyNameEn].filter(Boolean).join(' ');
  return { memberId: '', nameKr, nameEn, familyNameKr, givenNameKr, familyNameEn, givenNameEn };
}

function resetPatentExternalEditor() {
  for (const name of ['externalFamilyNameKr', 'externalGivenNameKr', 'externalFamilyNameEn', 'externalGivenNameEn']) setFormValue(elements.patentForm, name, '');
  if (state.patentInventorDraft) state.patentInventorDraft.editingExternalIndex = -1;
  if (elements.patentExternalAdd) elements.patentExternalAdd.textContent = '목록에 추가';
  if (elements.patentExternalCancel) elements.patentExternalCancel.hidden = true;
  if (elements.patentExternalStatus) elements.patentExternalStatus.textContent = '';
}

function onPatentExternalAdd(event) {
  event?.preventDefault();
  const draft = state.patentInventorDraft;
  if (!draft) return;
  const item = readPatentExternalInventor();
  if (!item.nameKr && !item.nameEn) {
    if (elements.patentExternalStatus) elements.patentExternalStatus.textContent = '추가할 발명자의 성 또는 이름을 입력해주세요.';
    elements.patentForm.elements.namedItem('externalFamilyNameKr')?.focus();
    return;
  }
  const items = collectPatentInventors().inventorOrder;
  const index = draft.editingExternalIndex;
  const editing = index >= 0 && index < items.length && !items[index].memberId;
  if (editing) items[index] = item;
  else items.push(item);
  draft.inventorOrder = items;
  draft.externalTouched = true;
  draft.orderTouched = true;
  markFormDirty(elements.patentForm);
  resetPatentExternalEditor();
  updatePatentInventorPreview();
  if (elements.patentExternalStatus) elements.patentExternalStatus.textContent = `${item.nameKr || item.nameEn} · ${editing ? '이름을 수정했습니다.' : `${items.length}번째로 추가했습니다.`}`;
  elements.patentForm.elements.namedItem('externalFamilyNameKr')?.focus();
}

function onPatentExternalKeydown(event) {
  if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || !event.target?.matches('[data-patent-external-name]')) return;
  onPatentExternalAdd(event);
}

function removePatentInventorAt(index) {
  const draft = state.patentInventorDraft;
  if (!draft || !Number.isInteger(index) || index < 0 || index >= draft.inventorOrder.length) return;
  draft.inventorOrder.splice(index, 1);
  if (draft.editingExternalIndex === index) resetPatentExternalEditor();
  else if (draft.editingExternalIndex > index) draft.editingExternalIndex -= 1;
  draft.orderTouched = true;
  markFormDirty(elements.patentForm);
  updatePatentInventorPreview();
  renderPatentInventorPicker();
}

function onPatentInventorOrderAction(event) {
  const button = event.target?.closest('[data-patent-inventor-action]');
  const draft = state.patentInventorDraft;
  if (!button || !draft) return;
  const index = Number(button.dataset.patentInventorIndex);
  const item = draft.inventorOrder[index];
  if (!Number.isInteger(index) || !item) return;
  event.preventDefault();
  if (button.dataset.patentInventorAction === 'remove') {
    removePatentInventorAt(index);
    elements.patentInventorOrder?.querySelector(`[data-patent-inventor-index="${Math.min(index, draft.inventorOrder.length - 1)}"][data-patent-inventor-action="remove"]`)?.focus();
    return;
  }
  if (button.dataset.patentInventorAction !== 'edit' || item.memberId) return;
  const pending = readPatentExternalInventor();
  if (pending.nameKr || pending.nameEn) {
    if (elements.patentExternalStatus) elements.patentExternalStatus.textContent = '입력 중인 이름을 먼저 추가하거나 수정을 마쳐주세요.';
    elements.patentExternalAdd?.focus();
    return;
  }
  draft.editingExternalIndex = index;
  // Old full names stay intact in the given-name box; never guess their surname.
  for (const lang of ['Kr', 'En']) {
    const hasParts = Object.prototype.hasOwnProperty.call(item, `givenName${lang}`) || Object.prototype.hasOwnProperty.call(item, `familyName${lang}`);
    setFormValue(elements.patentForm, `externalFamilyName${lang}`, item[`familyName${lang}`] || '');
    setFormValue(elements.patentForm, `externalGivenName${lang}`, hasParts ? item[`givenName${lang}`] || '' : item[`name${lang}`] || '');
  }
  if (elements.patentExternalAdd) elements.patentExternalAdd.textContent = '이름 수정 적용';
  if (elements.patentExternalCancel) elements.patentExternalCancel.hidden = false;
  if (elements.patentExternalStatus) elements.patentExternalStatus.textContent = `${item.nameKr || item.nameEn} · 이름을 수정하고 적용하세요.`;
  elements.patentForm.elements.namedItem('externalFamilyNameKr')?.focus();
}

function onPatentInventorInput(event) {
  if (!['externalFamilyNameKr', 'externalGivenNameKr', 'externalFamilyNameEn', 'externalGivenNameEn'].includes(event.target?.name)) return;
  if (state.patentInventorDraft) state.patentInventorDraft.externalTouched = true;
}

function onPatentInventorSelection(event) {
  const input = event.target?.closest('[data-patent-inventor-id]');
  const draft = state.patentInventorDraft;
  if (!input || !draft) return;
  const id = String(input.dataset.patentInventorId || '');
  const index = draft.inventorOrder.findIndex((entry) => entry.memberId === id);
  if (!input.checked) {
    if (index >= 0) removePatentInventorAt(index);
    return;
  }
  if (!id || index >= 0) return;
  const member = state.members.find((entry) => String(entry.id) === id)
    || draft.memberSnapshots.find((entry) => entry.memberId === id);
  if (!member) return;
  draft.inventorOrder.push({ memberId: id, nameKr: member.nameKr || member.name || member.nameEn || '', nameEn: member.nameEn || member.name || member.nameKr || '' });
  draft.orderTouched = true;
  markFormDirty(elements.patentForm);
  updatePatentInventorPreview();
  renderPatentInventorPicker();
}

function renderPatentInventorPicker() {
  const container = elements.patentInventorPicker;
  const draft = state.patentInventorDraft;
  if (!container || !draft) return;
  const available = patentMembersAvailable();
  if (draft.legacyPending && available) {
    // A delayed first snapshot may identify old text-only records. Keep anything
    // the administrator already typed instead of replacing it during editing.
    if (!draft.externalTouched && !draft.orderTouched) {
      const resolved = resolvePatentInventors(state.editingPatent || {}, state.members);
      draft.memberIds = [...resolved.memberIds];
      draft.memberSnapshots = [...resolved.memberSnapshots];
      const fields = buildPatentInventorFields({}, state.members, state.editingPatent || {});
      draft.inventorOrder = fields.inventorOrder;
      draft.lastFields = fields;

    }
    draft.legacyPending = false;
  }
  const members = available ? sortMembers(state.members.slice()) : [];
  const selected = new Set(draft.memberIds);
  const knownIds = new Set(members.map((member) => String(member.id)));
  const missing = draft.memberIds.filter((id) => !knownIds.has(id)).map((id) => {
    const snapshot = draft.memberSnapshots.find((member) => member.memberId === id) || {};
    return { id, nameKr: snapshot.nameKr, nameEn: snapshot.nameEn, savedInventor: true };
  });
  const items = [...members, ...missing];
  const read = state.collectionReads.get('members');
  const renderKey = JSON.stringify([items, draft.memberIds, read?.status, available]);
  if (renderKey === draft.renderKey) { updatePatentInventorPreview(); return; }
  draft.renderKey = renderKey;
  container.dataset.ready = String(available);
  const message = !available ? (read?.status === 'error'
    ? '멤버 목록을 불러오지 못했습니다. 저장된 발명자는 유지되며, 목록에 없는 발명자는 직접 입력할 수 있습니다.'
    : '멤버 목록을 불러오는 중입니다. 목록에 없는 발명자는 직접 입력할 수 있습니다.') : '';
  const searchMarkup = items.length ? `<label class="publication-picker__search-row"><input type="search" class="publication-picker__search-input" data-patent-inventor-search aria-label="발명자로 연결할 멤버 검색" placeholder="멤버 이름, 영문 이름 검색" value="${escapeHTML(state.patentInventorQuery)}"></label>` : '';
  container.innerHTML = `${message ? `<p class="muted" role="status">${escapeHTML(message)}</p>` : ''}${searchMarkup}${items.length
    ? `<div class="publication-member-picker__list patent-inventor-picker__list" role="region" aria-label="연구실 발명자 목록" tabindex="0">${items.map((member) => {
      const name = member.nameKr || member.nameEn || member.name || `저장된 멤버 (${member.id})`;
      const detail = member.savedInventor ? '저장된 멤버 연결 · 해제하려면 체크를 끄세요.' : member.nameEn || '';
      return `<label class="publication-picker__item patent-inventor-option" data-search="${escapeHTML(memberSearchableText(member))}"><input type="checkbox" data-patent-inventor-id="${escapeHTML(member.id)}" aria-label="${escapeHTML(name)} 발명자" ${selected.has(String(member.id)) ? 'checked' : ''}><span><strong>${escapeHTML(name)}</strong>${detail ? `<small class="muted">${escapeHTML(detail)}</small>` : ''}</span></label>`;
    }).join('')}</div>` : available ? '<p class="muted">등록된 멤버가 없습니다. 아래에 발명자를 직접 입력하세요.</p>' : ''}`;
  bindPublicationSearchInput(container, '[data-patent-inventor-search]', (query) => {
    state.patentInventorQuery = query;
    filterPublicationPicker(container, query);
  });
  if (items.length) filterPublicationPicker(container, state.patentInventorQuery);
  updatePatentInventorPreview();
}

function updatePatentRegistrationFields() {
  const granted = elements.patentForm.elements.namedItem('status').value === 'granted';
  qs('#patent-registration-fields').hidden = !granted;
  for (const key of ['registrationNumber', 'registrationDate']) {
    const field = elements.patentForm.elements.namedItem(key);
    field.disabled = !granted;
    field.required = granted;
  }
}

function updatePatentCountryFields() {
  const selector = qs('#patent-country');
  if (!selector) return;
  const fields = patentCountryFields(selector.value, state.editingPatent);
  for (const [name, value] of Object.entries(fields)) setFormValue(elements.patentForm, name, value);
}

function initializePatentCountry(item) {
  const selector = qs('#patent-country');
  if (!selector) return;
  const labels = { major: '주요 국가', other: '국가·지역 (가나다순)', jurisdiction: '기타 특허 관할', legacy: '기존 입력값' };
  const options = patentCountryOptions(item);
  selector.innerHTML = Object.entries(labels).map(([group, label]) => {
    const entries = options.filter((option) => option.group === group);
    if (!entries.length) return '';
    return `<optgroup label="${label}">${entries.map((option) => `<option value="${escapeHTML(option.code)}">${escapeHTML(option.countryKr || option.countryEn || '미지정')}${option.legacy ? ' (기존값)' : ''}</option>`).join('')}</optgroup>`;
  }).join('');
  selector.value = resolvePatentCountry(item).code;
  updatePatentCountryFields();
}

function resetPatentForm() {
  elements.patentForm.reset();
  state.editingPatent = null;
  elements.patentTitle.textContent = '특허 추가';
  initializePatentInventors();
  initializePatentCountry();
  updatePatentRegistrationFields();
  markFormClean(elements.patentForm);
}

function loadPatentForm(item) {
  resetPatentForm();
  state.editingPatent = structuredClone(item);
  elements.patentTitle.textContent = '특허 수정';
  for (const field of elements.patentForm.elements) {
    if (field.name) setFormValue(elements.patentForm, field.name, item[field.name] || '');
  }
  initializePatentInventors(item);
  initializePatentCountry(item);
  updatePatentRegistrationFields();
  markFormClean(elements.patentForm);
  openEditor('patent');
}

async function handlePatentSubmit(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (form.dataset.busy === 'true' || !state.user) return;
  const pendingInventor = readPatentExternalInventor();
  if (pendingInventor.nameKr || pendingInventor.nameEn || state.patentInventorDraft?.editingExternalIndex >= 0) {
    showNotice('입력 중인 발명자를 목록에 추가하거나 이름 수정을 적용한 뒤 저장해주세요.', 'warning');
    elements.patentExternalAdd?.focus();
    return;
  }
  const values = { ...Object.fromEntries(new FormData(form)), ...collectPatentInventors() };
  for (const name of ['externalFamilyNameKr', 'externalGivenNameKr', 'externalFamilyNameEn', 'externalGivenNameEn']) delete values[name];
  const validationError = validatePatent(values);
  if (validationError) return showNotice(validationError, 'warning');
  const normalizedNumber = (value) => String(value || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const duplicate = state.patents.find((item) => item.id !== state.editingPatent?.id
    && normalizedNumber(item.applicationNumber) === normalizedNumber(values.applicationNumber)
    && patentText(item, 'country') === (values.countryKr || ''));
  if (duplicate) return showNotice('같은 국가와 출원번호의 특허가 있습니다. 기존 항목을 수정해주세요.', 'warning');
  const payload = normalizePatent({ ...values, sortOrder: state.editingPatent?.sortOrder ?? 999 });
  delete payload.id;
  if (payload.status !== 'granted') { payload.registrationNumber = ''; payload.registrationDate = ''; }
  setFormBusy(form, true);
  showNotice('특허 정보를 저장하는 중입니다.', 'info');
  try {
    const id = await saveDocument(COLLECTIONS.patents, state.editingPatent?.id || null, payload);
    state.patents = sortPatents([...state.patents.filter((item) => item.id !== id), { ...payload, id, updatedAt: new Date().toISOString() }]);
    state.patentFilter = 'all';
    state.patentQuery = '';
    elements.patentSearchInput.value = '';
    renderPatentsList(); renderSummary();
    showNotice('특허 정보가 저장되었습니다.', 'success');
    resetPatentForm(); closeEditor('patent');
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '특허 저장에 실패했습니다.'), 'danger');
  } finally {
    setFormBusy(form, false);
    updatePatentRegistrationFields();
  }
}

function renderPatentsList() {
  if (!elements.patentList) return;
  if (renderCollectionReadState('patents')) return;
  const filters = [['all', '전체'], ['granted', '등록'], ['pending', '출원']];
  state.patentFilter = renderFilterSegments(elements.patentFilterTabs, 'patent', filters, state.patentFilter);
  const filtered = filterPatents(state.patents, state.patentQuery, state.patentFilter);
  const pageData = paginateItems(filtered, state.patentPage);
  state.patentPage = pageData.page;
  elements.patentList.innerHTML = pageData.items.map((item) => {
    const title = patentText(item, 'title');
    return `<article class="admin-item-card admin-item-card--publication">
      ${adminRecordMenuButton('patent', item.id, title)}
      <div class="admin-item-main admin-item-main--single"><div class="admin-item-content">
        <div class="card-topline"><strong>${escapeHTML(title)}</strong><span class="status-pill">${patentStatusLabel(item.status)}</span></div>
        ${item.titleEn ? `<p class="muted">${escapeHTML(item.titleEn)}</p>` : ''}
        <p>${escapeHTML(patentText(item, 'inventors'))}</p>
        <p class="muted">출원 ${escapeHTML(item.applicationNumber)} · ${escapeHTML(item.applicationDate)}</p>
        ${item.status === 'granted' ? `<p class="muted">등록 ${escapeHTML(item.registrationNumber)} · ${escapeHTML(item.registrationDate)}</p>` : ''}
      </div></div>
    </article>`;
  }).join('') || emptyAdmin(state.patents.length ? '검색 조건에 맞는 특허가 없습니다.' : '특허 추가 버튼으로 첫 특허를 등록해주세요.');
  elements.patentPagination.innerHTML = paginationMarkup('patent', pageData.page, pageData.pages);
  bindPagination(elements.patentPagination, 'patentPage');
}

async function removePatent(item) {
  const title = patentText(item, 'title');
  const ok = await confirmMoveToTrash('특허를', title);
  if (!ok) return;
  try {
    const trashEntry = await moveItemToTrash('patent', COLLECTIONS.patents, item, title);
    state.patents = state.patents.filter((entry) => entry.id !== item.id);
    state.trash = sortTrashItems([trashEntry, ...state.trash.filter((entry) => entry.id !== trashEntry.id)]);
    renderPatentsList(); renderTrashList(); renderSummary();
    showNotice('특허가 휴지통으로 이동되었습니다.', 'success');
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '특허 삭제에 실패했습니다.'), 'danger');
  }
}

let publicationYearRoot;
function renderPublicationYearControl() {
  const years = [...new Set(state.publications.filter(item => item.year).map(item => String(item.year)))]
    .sort((a, b) => Number(b) - Number(a));
  const items = [{ value: 'all', label: '전체' }, ...years.map(year => ({ value: year, label: year }))];
  if (!years.includes(state.publicationFilter)) state.publicationFilter = 'all';
  publicationYearRoot ??= createRoot(elements.publicationYearControl);
  publicationYearRoot.render(createElement(Select, {
    id: 'publication-year', items, value: state.publicationFilter, onValueChange: selectPublicationYear
  }));
}

function publicationItemMarkup(item) {
  const ym = publicationYearMonthLabel(item);
  const indexing = publicationIndexingLabel(item.indexing, 'kr');
  const indexClass = indexing ? indexing.toLowerCase().replace(/[^a-z]+/g, '') : '';
  return `
    <article class="admin-item-card admin-item-card--publication">
      ${adminRecordMenuButton('publication', item.id, item.title)}
      <div class="admin-item-main admin-item-main--single">
        <div class="admin-item-content">
          <div class="card-topline"><strong>${escapeHTML(item.title)}</strong>${indexing ? `<span class="index-pill ${indexClass ? `index-pill--${escapeHTML(indexClass)}` : ''}">${escapeHTML(indexing)}</span>` : ''}</div>
          ${ym ? `<p class="muted">${escapeHTML(ym)}</p>` : ''}
          <p class="muted">${escapeHTML(item.authors)}</p>
          <p>${escapeHTML(item.journal)}${item.doi || item.url ? ` · ${escapeHTML(item.doi || item.url)}` : ''}</p>
        </div>
      </div>
    </article>
  `;
}

function renderPublicationsList() {
  if (!elements.publicationList) return;
  if (renderCollectionReadState('publications')) return;
  renderPublicationYearControl();
  const filteredPublications = state.publications.filter((item) => matchesSearch(state.publicationQuery, ...publicationSearchValues(item)));
  if (state.publicationQuery && !filteredPublications.length) {
    elements.publicationList.innerHTML = emptyAdmin(`“${state.publicationQuery}” 검색 결과가 없습니다. 제목, 저자, 저널 또는 DOI를 다시 확인해주세요.`);
    elements.publicationPagination.innerHTML = '';
    return;
  }
  let groups;
  let pageData;
  if (state.publicationFilter === 'all') {
    pageData = paginateItems(filteredPublications, state.publicationPage);
    groups = Object.entries(groupBy(pageData.items, (item) => item.year || '기타')).sort((a, b) => numericYearSort(b[0]) - numericYearSort(a[0]));
  } else {
    const filtered = filteredPublications.filter((item) => String(item.year) === String(state.publicationFilter));
    pageData = paginateItems(filtered, state.publicationPage);
    groups = [[state.publicationFilter, pageData.items]];
  }
  state.publicationPage = pageData.page;
  elements.publicationList.innerHTML = groups.map(([year, items]) => adminSection(`${year} (${items.length}편)`, items.map(publicationItemMarkup).join('') || emptyAdmin('없음'))).join('');
  elements.publicationPagination.innerHTML = paginationMarkup('publication', pageData.page, pageData.pages);
  bindPagination(elements.publicationPagination, 'publicationPage');
}

function normalizeBoardCategory(category = '') {
  const key = String(category || '').trim().toLowerCase();
  if (['conference', 'poster', 'oral'].includes(key)) return 'conference';
  if (['workshop', 'seminar'].includes(key)) return 'workshop';
  if (['equipment', 'news', 'lab-equipment', 'labequipment'].includes(key)) return 'equipment';
  if (['other', 'notice', 'misc', 'article', 'articles'].includes(key)) return 'other';
  return key || 'other';
}

function boardAdminFilters() {
  return [['all', '전체'], ['other', '소식·기사'], ['conference', '학회'], ['workshop', '워크숍'], ['equipment', '실험실 장비 목록']];
}

function renderBoardFilterTabs() {
  const filters = boardAdminFilters();
  if (!filters.some(([value]) => value === state.boardFilter)) state.boardFilter = 'all';
  state.boardFilter = renderFilterSegments(elements.boardFilterTabs, 'board', filters, state.boardFilter);
}

function boardItemMarkup(item) {
  return `
    <article class="admin-item-card admin-item-card--board">
      ${adminRecordMenuButton('board', item.id, item.title)}
      <div class="admin-item-main">
        <div class="admin-item-thumb">${boardStoredImageUrls(item)[0] ? `<img src="${escapeHTML(rootAsset(boardStoredImageUrls(item)[0], root))}" alt="${escapeHTML(item.title)}">` : `<span>${escapeHTML(boardCategoryLabel(item.category).slice(0,1) || '소')}</span>`}</div>
        <div class="admin-item-content">
          <div class="card-topline"><strong>${escapeHTML(item.title)}</strong><span class="status-badge">${escapeHTML(boardCategoryLabel(item.category))}</span></div>
          <p class="admin-item-meta"><span><i class="ph ph-calendar-blank" aria-hidden="true"></i>${escapeHTML(item.date || '작성일 미정')}</span></p>
          ${item.description ? `<p>${escapeHTML(item.description)}</p>` : ''}
          ${item.linkUrl ? `<p class="muted">${escapeHTML(item.linkUrl)}</p>` : ''}
          ${item.youtubeUrl ? `<p class="muted">${escapeHTML(item.youtubeUrl)}</p>` : ''}
        </div>
      </div>
    </article>
  `;
}

function boardCategoryLabel(category = '') {
  const map = { conference: '학회', poster: '학회', oral: '학회', workshop: '워크숍', equipment: '실험실 장비 목록', news: '실험실 장비 목록', notice: '소식·기사', other: '소식·기사' };
  return map[normalizeBoardCategory(category)] || '소식·기사';
}

function renderBoardList() {
  if (!elements.boardList) return;
  if (renderCollectionReadState('board')) return;
  renderBoardFilterTabs();
  const items = (state.boardFilter === 'all' ? state.board : state.board.filter((item) => normalizeBoardCategory(item.category) === state.boardFilter)).filter((item) => matchesSearch(state.boardQuery, ...boardSearchValues(item)));
  if (state.boardQuery && !items.length) {
    elements.boardList.innerHTML = emptyAdmin(`“${state.boardQuery}” 검색 결과가 없습니다. 제목, 설명 또는 링크를 다시 확인해주세요.`);
    elements.boardPagination.innerHTML = '';
    return;
  }
  const pageData = paginateItems(items, state.boardPage);
  state.boardPage = pageData.page;
  elements.boardList.innerHTML = adminSection(`게시판 (${items.length})`, pageData.items.map(boardItemMarkup).join('') || emptyAdmin('없음'));
  elements.boardPagination.innerHTML = paginationMarkup('board', pageData.page, pageData.pages);
  bindPagination(elements.boardPagination, 'boardPage');
}

function renderTrashFilterTabs() {
  if (!elements.trashFilterTabs) return;
  const filters = [
    ['all', '전체'],
    ['member', '멤버'],
    ['project', '과제'],
    ['publication', '논문'],
    ['patent', '특허'],
    ['board', '게시판']
  ];
  state.trashFilter = renderFilterSegments(elements.trashFilterTabs, 'trash', filters, state.trashFilter);
}

function trashItemMarkup(item) {
  const deletedAt = String(item.deletedAt || '').slice(0, 10);
  const purgeAt = String(item.purgeAfterAt || '').slice(0, 10);
  return `
    <article class="admin-item-card admin-item-card--trash">
      ${adminRecordMenuButton('trash', item.id, trashTitle(item))}
      <div class="admin-item-main admin-item-main--single">
        <div class="admin-item-content">
          <div class="card-topline">
            <strong>${escapeHTML(trashTitle(item))}</strong>
            <span class="status-badge is-alumni">${escapeHTML(trashTypeLabel(item.itemType))}</span>
          </div>
          <p class="muted">삭제일 · ${escapeHTML(deletedAt || '-')}</p>
          <p class="muted">자동 삭제 예정 · ${escapeHTML(purgeAt || '-')}</p>
          <p>${escapeHTML(item.originalId || '')}</p>
        </div>
      </div>
    </article>
  `;
}

function renderTrashList() {
  if (!elements.trashList) return;
  if (renderCollectionReadState('trash')) return;
  renderTrashFilterTabs();
  const items = (state.trashFilter === 'all' ? state.trash : state.trash.filter((item) => item.itemType === state.trashFilter)).filter((item) => matchesSearch(state.trashQuery, ...trashSearchValues(item)));
  const pageData = paginateItems(items, state.trashPage);
  state.trashPage = pageData.page;
  const groups = Object.entries(groupBy(pageData.items, (item) => trashTypeLabel(item.itemType))).map(([title, groupItems]) => adminSection(`${title} (${groupItems.length})`, groupItems.map(trashItemMarkup).join('') || emptyAdmin('없음')));
  elements.trashList.innerHTML = groups.join('') || emptyAdmin('휴지통이 비어 있습니다.');
  if (elements.trashPagination) {
    elements.trashPagination.innerHTML = paginationMarkup('trash', pageData.page, pageData.pages);
    bindPagination(elements.trashPagination, 'trashPage');
  }
}

function adminSection(title, content, className = '') { return `<section class="admin-list-section${className ? ` ${escapeHTML(className)}` : ''}"><h3>${escapeHTML(title)}</h3>${content}</section>`; }
function emptyAdmin(text) { return `<div class="admin-empty" role="status"><strong>표시할 항목이 없습니다.</strong><span>${escapeHTML(text)}</span></div>`; }

function adminRecordMenuButton(kind, id, title) {
  return `<div class="admin-item-actions admin-item-actions--corner">
    <button type="button" class="context-menu-trigger" data-admin-record-menu data-${kind}-action="more"
      data-id="${escapeHTML(id)}" aria-label="${escapeHTML(title)} 더보기" aria-haspopup="menu"
      aria-expanded="false" title="더보기">⋯</button>
  </div>`;
}

function bindRecordMenus(list, kind, collection, actions) {
  if (!list) return;
  const attribute = `data-${kind}-action`;
  function open(trigger, x, y) {
    const record = state[collection].find(item => String(item.id) === trigger.dataset.id);
    if (!record) return;
    const inTrash = kind === 'trash';
    const items = [
      inTrash
        ? { label: '복원', icon: menuIcons.restore, action: () => actions.restore(record) }
        : { label: '수정', icon: menuIcons.edit, action: () => actions.edit(record) },
      'separator',
      {
        label: inTrash ? '영구 삭제…' : '휴지통으로 이동…',
        icon: menuIcons.trash, destructive: true,
        action: () => inTrash ? actions.purge(record) : actions.delete(record)
      }
    ];
    openContextMenu({ trigger, x, y, label: trigger.getAttribute('aria-label'), items });
  }
  list.addEventListener('click', event => {
    const button = event.target.closest(`[${attribute}]`);
    if (!button) return;
    const action = button.getAttribute(attribute);
    if (action === 'more') return open(button);
    const record = state[collection].find(item => String(item.id) === button.dataset.id);
    if (record && Object.hasOwn(actions, action)) actions[action](record);
  });
  list.addEventListener('contextmenu', event => {
    if (window.getSelection()?.toString() || event.target.closest('a,input,textarea,select,[contenteditable="true"]')) return;
    const trigger = event.target.closest('.admin-item-card')?.querySelector('[data-admin-record-menu]');
    if (!trigger) return;
    event.preventDefault();
    if (event.clientX || event.clientY) open(trigger, event.clientX, event.clientY);
    else open(trigger);
  });
}

function loadMemberForm(member) {
  state.editingMember = structuredClone(member);
  state.memberPhotoRemoved = false;
  elements.memberTitle.textContent = '멤버 수정';
  const form = elements.memberForm;
  [
    ['nameKr', member.nameKr || ''],
    ['nameEn', formatEnglishName(member.nameEn || '')],
    ['group', member.group || 'graduateStudent'],
    ['track', member.track || 'none'],
    ['course', member.course || 'ms'],
    ['email', member.email || ''],
    ['bioKr', firstFilledValue(member.bioKr, member.bio)],
    ['bioEn', firstFilledValue(member.bioEn, member.bio)],
    ['researchInterestKr', firstFilledValue(member.researchInterestKr, member.researchInterest)],
    ['researchInterestEn', firstFilledValue(member.researchInterestEn, member.researchInterest)],
    ['coursesInfo', member.coursesInfo || ''],
    ['currentPositionKr', firstFilledValue(member.currentPositionKr, member.currentPosition)],
    ['currentPositionEn', firstFilledValue(member.currentPositionEn, member.currentPosition)],
    ['status', member.status || 'enrolled'],
    ['graduationYear', member.graduationYear || ''],
    ['startYear', member.startYear || member.admissionYear || member.entranceYear || member.entryYear || member.enrollmentYear || member.enterYear || ''],
    ['startSemester', member.startSemester || member.admissionSemester || member.entranceSemester || member.entrySemester || member.enrollmentSemester || member.enterSemester || member.semester || '']
  ].forEach(([field, value]) => setFormValue(form, field, value));
  [
    ['bachelorsSchoolKr', member.bachelorsSchoolKr || ''],
    ['bachelorsSchoolEn', member.bachelorsSchoolEn || member.bachelorsSchool || ''],
    ['bachelorsMajorKr', member.bachelorsMajorKr || ''],
    ['bachelorsMajorEn', member.bachelorsMajorEn || member.bachelorsMajor || ''],
    ['mastersSchoolKr', member.mastersSchoolKr || ''],
    ['mastersSchoolEn', member.mastersSchoolEn || member.mastersSchool || ''],
    ['mastersMajorKr', member.mastersMajorKr || ''],
    ['mastersMajorEn', member.mastersMajorEn || member.mastersMajor || ''],
    ['doctoralSchoolKr', member.doctoralSchoolKr || ''],
    ['doctoralSchoolEn', member.doctoralSchoolEn || member.doctoralSchool || ''],
    ['doctoralMajorKr', member.doctoralMajorKr || ''],
    ['doctoralMajorEn', member.doctoralMajorEn || member.doctoralMajor || '']
  ].forEach(([field, value]) => setFormValue(form, field, value));
  renderMemberCourseSchedule(member.courseSchedule || []);
  renderMemberExperienceRows(member.experienceEntries || []);
  updateFileInputLabel(elements.memberPhotoInput, elements.memberPhotoFileName);
  renderMemberPhotoPreview();
  state.memberPublicationQuery = '';
  renderMemberPublicationPicker(member.publicationLinks || []);
  renderMemberProjectPicker(member.projectLinks || []);
  updateMemberEducationVisibility();
  markFormClean(form);
  openEditor('member');
}
function loadProjectForm(project) {
  state.editingProject = structuredClone(project);
  elements.projectTitle.textContent = '과제 수정';
  const form = elements.projectForm;
  setFormValue(form, 'titleKr', project.titleKr || project.title || '');
  setFormValue(form, 'titleEn', project.titleEn || project.title || '');
  setFormValue(form, 'descriptionKr', project.descriptionKr || project.description || '');
  setFormValue(form, 'descriptionEn', project.descriptionEn || project.description || '');
  ['status','period','leadRole'].forEach((field) => setFormValue(form, field, project[field] || ''));
  renderProjectLeadOptions();
  setFormValue(form, 'principalInvestigator', project.principalInvestigatorId || resolveProjectInvestigatorMember(project)?.id || project.principalInvestigator || '');
  setFormValue(form, 'tagsKr', ((project.tagsKr && project.tagsKr.length) ? project.tagsKr : project.tags || []).join(', '));
  setFormValue(form, 'tagsEn', ((project.tagsEn && project.tagsEn.length) ? project.tagsEn : project.tags || []).join(', '));
  renderProjectFigurePreview();
  markFormClean(form);
  openEditor('project');
}
function loadPublicationForm(item) {
  state.editingPublication = structuredClone(item);
  state.publicationMemberQuery = '';
  elements.publicationTitle.textContent = '논문 수정';
  const form = elements.publicationForm;
  ['title','authors','journal','year','month','doi','abstract','indexing'].forEach((field) => setFormValue(form, field, field === 'doi' ? (item.doi || item.url || '') : (item[field] || '')));
  renderPublicationMemberPicker(resolvePublicationMemberLinks(item));
  markFormClean(form);
  openEditor('publication');
}
function loadBoardForm(item) {
  state.editingBoard = structuredClone(item);
  elements.boardTitle.textContent = '게시판 수정';
  const form = elements.boardForm;
  setFormValue(form, 'category', normalizeBoardCategory(item.category || 'conference'));
  ['title','description','linkUrl','youtubeUrl','date'].forEach((field) => setFormValue(form, field, item[field] || ''));
  state.boardImageRemoved = false;
  state.pendingBoardFiles = [];
  revokeBoardPreviewUrls();
  state.pendingBoardPreviews = [];
  updateFileInputLabel(elements.boardImageInput, elements.boardImageFileName);
  renderBoardImagePreview();
  markFormClean(form);
  openEditor('board');
}

async function quickGraduate(member) {
  const year = await openDialog({ title: '졸업 처리', message: '졸업 연도를 입력하세요.', inputLabel: '졸업 연도', defaultValue: member.graduationYear || new Date().getFullYear().toString(), type: 'prompt' });
  if (year === null) return;
  const currentPosition = await openDialog({ title: '현재 소속', message: '현재 소속을 입력하세요.', inputLabel: '현재 소속', defaultValue: member.currentPosition || '', type: 'prompt' });
  if (currentPosition === null) return;
  const currentPositionValue = String(currentPosition).trim();
  const payload = {
    ...member,
    status: 'alumni',
    graduationYear: String(year).trim(),
    currentPositionKr: currentPositionValue,
    currentPositionEn: firstFilledValue(member.currentPositionEn, currentPositionValue),
    currentPosition: currentPositionValue,
    enrolledGroup: member.enrolledGroup || member.group,
    enrolledCourse: member.enrolledCourse || member.course,
    enrolledTrack: member.enrolledTrack || member.track
  };
  await saveDocument(COLLECTIONS.members, member.id, payload);
  state.members = activeItems(sortMembers(mergeMembers(state.members, [{ ...payload, updatedAt: new Date().toISOString() }])));
  state.memberFilter = 'alumni';
  renderMembersList();
  renderSummary();
  showNotice('졸업 처리되었습니다.', 'success');
}
function memberFilterFor(member) {
  if (!member) return 'pi';
  if (member.group === 'pi') return 'pi';
  if (member.group === 'researchProfessor') return 'research';
  if (member.group === 'studentResearcher') return 'undergrad';
  if (member.group === 'alumni' || member.status === 'alumni') return 'alumni';
  return member.course === 'phd' ? 'phd' : 'ms';
}

async function quickRestore(member) {
  const restoredGroup = member.enrolledGroup || (member.group === 'alumni' ? 'graduateStudent' : member.group);
  const restoredCourse = member.enrolledCourse || (member.course === 'alumni' ? 'ms' : member.course);
  const restoredTrack = member.enrolledTrack || (member.track || 'none');
  const payload = { ...member, status: 'enrolled', graduationYear: '', group: restoredGroup, course: restoredCourse, track: restoredTrack };
  await saveDocument(COLLECTIONS.members, member.id, payload);
  state.members = activeItems(sortMembers(mergeMembers(state.members, [{ ...payload, updatedAt: new Date().toISOString() }])));
  state.memberFilter = memberFilterFor(payload);
  renderMembersList();
  renderSummary();
  showNotice('재학 상태로 변경되었습니다.', 'success');
}
async function removeMember(member) {
  const ok = await confirmMoveToTrash('멤버를', memberDisplayName(member));
  if (!ok) return;
  try {
    const trashEntry = await moveItemToTrash('member', COLLECTIONS.members, member, memberDisplayName(member));
    state.members = state.members.filter((item) => item.id !== member.id);
    state.trash = sortTrashItems([trashEntry, ...state.trash.filter((item) => item.id !== trashEntry.id)]);
    renderMembersList();
    renderTrashList();
    renderSummary();
    showNotice('멤버가 휴지통으로 이동되었습니다.', 'success');
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '멤버 삭제에 실패했습니다.'), 'danger');
  }
}
async function removeProject(project) {
  const title = localizedProjectTitle(project, 'kr');
  const ok = await confirmMoveToTrash('과제를', title);
  if (!ok) return;
  try {
    const trashEntry = await moveItemToTrash('project', COLLECTIONS.projects, project, title);
    state.projects = state.projects.filter((item) => item.id !== project.id);
    state.trash = sortTrashItems([trashEntry, ...state.trash.filter((item) => item.id !== trashEntry.id)]);
    renderProjectsList();
    renderTrashList();
    renderSummary();
    showNotice('과제가 휴지통으로 이동되었습니다.', 'success');
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '과제 삭제에 실패했습니다.'), 'danger');
  }
}
async function removePublication(item) {
  const ok = await confirmMoveToTrash('논문을', item.title);
  if (!ok) return;
  try {
    const trashEntry = await moveItemToTrash('publication', COLLECTIONS.publications, item, item.title);
    state.publications = state.publications.filter((pub) => pub.id !== item.id);
    state.trash = sortTrashItems([trashEntry, ...state.trash.filter((entry) => entry.id !== trashEntry.id)]);
    renderPublicationsList();
    renderTrashList();
    renderSummary();
    showNotice('논문이 휴지통으로 이동되었습니다.', 'success');
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '논문 삭제에 실패했습니다.'), 'danger');
  }
}
async function removeBoard(item) {
  const ok = await confirmMoveToTrash('게시글을', item.title);
  if (!ok) return;
  try {
    const trashEntry = await moveItemToTrash('board', COLLECTIONS.board, item, item.title);
    state.board = state.board.filter((entry) => entry.id !== item.id);
    state.trash = sortTrashItems([trashEntry, ...state.trash.filter((entry) => entry.id !== trashEntry.id)]);
    renderBoardList();
    renderTrashList();
    renderSummary();
    showNotice('게시글이 휴지통으로 이동되었습니다.', 'success');
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '게시글 삭제에 실패했습니다.'), 'danger');
  }
}

async function restoreTrash(item) {
  const ok = await openDialog({ title: '휴지통 복원', message: `${trashTitle(item)} 항목을 복원할까요?`, type: 'confirm', confirmText: '복원' });
  if (!ok) return;
  try {
    await restoreTrashItem(item);
    state.trash = state.trash.filter((entry) => entry.id !== item.id);
    renderTrashList();
    renderSummary();
    showNotice('항목이 복원되었습니다.', 'success');
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '휴지통 복원에 실패했습니다.'), 'danger');
  }
}

async function purgeTrash(item) {
  const ok = await openDialog({
    title: '이 항목을 영구 삭제할까요?',
    message: `“${trashTitle(item)}” 항목을 삭제하면 복원할 수 없습니다.`,
    type: 'confirm', confirmText: '영구 삭제', destructive: true
  });
  if (!ok) return;
  try {
    await permanentlyDeleteTrashItem(item);
    state.trash = state.trash.filter((entry) => entry.id !== item.id);
    renderTrashList();
    renderSummary();
  } catch (error) {
    console.error(error);
    showNotice(adminErrorMessage(error, '영구 삭제에 실패했습니다.'), 'danger');
  }
}

function showNotice(message, tone = 'info') {
  const target = (!elements.dashboardView?.hidden && qs('#notice-area')) || elements.authNotice || qs('#notice-area');
  if (!target) return;
  target.textContent = message;
  target.className = `notice-banner is-${tone}`;
  target.hidden = false;
  window.clearTimeout(showNotice.timer);
  if (tone !== 'danger' && target !== elements.authNotice) {
    showNotice.timer = window.setTimeout(() => { target.hidden = true; }, tone === 'success' ? 4200 : 6000);
  }
}

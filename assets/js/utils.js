export function escapeHTML(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function slugify(value = '') {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getInitials(name = '') {
  const initials = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((chunk) => chunk[0])
    .join('')
    .toUpperCase();
  return initials || 'GEH';
}

export function formatEnglishName(value = '') {
  const text = String(value || '').trim();
  if (!text) return '';
  if (!text.includes(',')) return text;
  const parts = text.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return text.replace(/\s+/g, ' ').trim();
  return `${parts.slice(1).join(' ')} ${parts[0]}`.replace(/\s+/g, ' ').trim();
}

function hasMeaningfulValue(value) {
  if (Array.isArray(value)) return value.length > 0;
  if (value === 0 || value === false) return true;
  return value !== undefined && value !== null && String(value).trim() !== '';
}

function mergeObjects(base = {}, override = {}) {
  const result = { ...base };
  Object.entries(override).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      result[key] = value;
      return;
    }
    if (key === 'photoRemoved' && value === true) {
      result.photoRemoved = true;
      result.photoUrl = '';
      result.photoPath = '';
      return;
    }
    if ((key === 'photoUrl' || key === 'photoPath' || key === 'figureUrl' || key === 'figurePath' || key === 'imageUrl' || key === 'imagePath') && value === '') {
      result[key] = '';
      return;
    }
    if (hasMeaningfulValue(value)) result[key] = value;
  });
  return result;
}

function semanticKey(value = '') {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, '');
}

export function memberSemanticKey(item = {}) {
  return semanticKey(item.id || item.documentId || item.email || item.nameKr || item.nameEn || item.name || '');
}

function memberCompletenessScore(member = {}) {
  return Object.values(member).reduce((score, value) => {
    if (Array.isArray(value)) return score + value.length * 2;
    if (value === false || value === 0) return score + 1;
    return score + (value !== undefined && value !== null && String(value).trim() ? 1 : 0);
  }, 0);
}

// Firestore document IDs are the stable identity of a member. Names are editable
// display fields and must never make an otherwise valid member collide with or
// disappear behind another record.
export function dedupeMembers(items = []) {
  const selected = new Map();
  (Array.isArray(items) ? items : []).forEach((member, index) => {
    const key = memberSemanticKey(member) || `member-index-${index}`;
    const current = selected.get(key);
    if (!current || memberCompletenessScore(member) > memberCompletenessScore(current)) {
      selected.set(key, member);
    }
  });
  return [...selected.values()];
}

export function projectSemanticKey(item = {}) {
  return semanticKey(item.id || item.titleKr || item.titleEn || item.title || '');
}

export function publicationSemanticKey(item = {}) {
  return semanticKey(item.id || item.doi || item.title || item.url || `${item.year || ''}-${item.title || ''}`);
}

export function boardSemanticKey(item = {}) {
  return semanticKey(item.id || item.title || '');
}

export function groupBy(items = [], keyGetter) {
  return items.reduce((acc, item) => {
    const key = keyGetter(item);
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
}

export function rootAsset(path = '', root = '.') {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/.test(path)) return path;
  const aliases = {
    'assets/images/members/jongseok-park.png': 'assets/images/members/jongseok-park.webp',
    'assets/images/members/kwangya-lee.png': 'assets/images/members/kwangya-lee.webp'
  };
  const source = path.replace(/^\.\//, '');
  const normalized = aliases[source] || source;
  return root === '.' ? normalized : `${root}/${normalized}`;
}

export function toTimeValue(value) {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const time = Date.parse(value);
    return Number.isNaN(time) ? 0 : time;
  }
  if (value?.seconds) return value.seconds * 1000;
  if (typeof value?.toDate === 'function') return value.toDate().getTime();
  return 0;
}

export function formatDate(value, locale = 'ko-KR') {
  const time = toTimeValue(value);
  const date = time ? new Date(time) : new Date();
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function normalizeString(value = '') {
  return String(value || '').trim().toLowerCase();
}

function normalizeDoiValue(value = '') {
  const text = String(value || '').trim();
  if (!text) return '';
  const withoutLabel = text.replace(/^doi\s*:\s*/i, '').trim();
  const doiUrlMatch = withoutLabel.match(/^https?:\/\/(?:dx\.)?doi\.org\/(.+)$/i);
  if (doiUrlMatch?.[1]) return doiUrlMatch[1].trim();
  return withoutLabel;
}

function hasExplicitKey(item = {}, key) {
  return Object.prototype.hasOwnProperty.call(item, key) && String(item[key] ?? '').trim() !== '';
}

function extractYear(value = '') {
  const text = String(value || '').trim();
  if (!text) return '';
  const years = text.match(/(?:19|20)\d{2}/g);
  return years?.length ? years[years.length - 1] : '';
}

function extractMonth(value = '') {
  const text = String(value || '').trim();
  if (!text) return '';
  const numeric = Number(text);
  if (Number.isFinite(numeric) && numeric >= 1 && numeric <= 12) {
    return String(numeric).padStart(2, '0');
  }
  const yearMonthMatch = text.match(/(?:19|20)\d{2}\s*(?:[.\-/]|년|\s)\s*(0?[1-9]|1[0-2])(?:(?:\s*(?:[.\-/]|월))|\b)/);
  if (yearMonthMatch?.[1]) return String(Number(yearMonthMatch[1])).padStart(2, '0');
  const monthMatch = text.match(/(?:^|[^\d])(0?[1-9]|1[0-2])\s*월/);
  if (monthMatch?.[1]) return String(Number(monthMatch[1])).padStart(2, '0');
  return '';
}

function extractMonthFromDateLike(value = '') {
  const text = String(value || '').trim();
  if (!text) return '';
  const match = text.match(/(?:19|20)\d{2}\s*[-/.]\s*(0?[1-9]|1[0-2])\s*[-/.]\s*(0?[1-9]|[12]\d|3[01])/);
  return match?.[1] ? String(Number(match[1])).padStart(2, '0') : '';
}

function publicationYearSource(item = {}) {
  return [
    item.year,
    item.yearMonth,
    item.yearmonth,
    item.date,
    item.publicationDate,
    item.publishDate,
    item.publishedDate,
    item.publishedAt,
    item.acceptedDate,
    item.acceptedAt,
    item.issuedAt,
    item.issueDate,
    item.releaseDate,
    item.ym
  ];
}

function publicationMonthSource(item = {}) {
  return [
    item.month,
    item.publicationMonth,
    item.publishMonth,
    item.publishedMonth,
    item.acceptedMonth,
    item.yearMonth,
    item.yearmonth,
    item.date,
    item.publicationDate,
    item.publishDate,
    item.publishedDate,
    item.publishedAt,
    item.acceptedDate,
    item.acceptedAt,
    item.issuedAt,
    item.issueDate,
    item.releaseDate,
    item.ym
  ];
}

function derivePublicationYear(item = {}) {
  for (const value of publicationYearSource(item)) {
    const year = extractYear(value);
    if (year) return year;
  }
  return '';
}

function derivePublicationMonth(item = {}) {
  for (const value of publicationMonthSource(item)) {
    const month = extractMonth(value) || extractMonthFromDateLike(value);
    if (month) return month;
  }
  return '';
}

export function publicationYearMonthLabel(item = {}, options = {}) {
  const separator = options.separator ?? '.';
  const year = derivePublicationYear(item);
  const month = derivePublicationMonth(item);
  if (!year) return '';
  return month ? `${year}${separator}${month}` : String(year);
}

export function normalizeProjectPeriod(value = '') {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text
    .replace(/\s*[~∼〜]\s*/g, '–')
    .replace(/\s*[-—–]\s*/g, '–')
    .replace(/\s*\/\s*/g, ' / ');
}

function mapStatus(value = '') {
  const text = normalizeString(value);
  if (text.includes('alumni') || text.includes('gradu') || text.includes('졸업')) return 'alumni';
  if (text.includes('active') || text.includes('enrolled') || text.includes('재학')) return 'enrolled';
  return 'enrolled';
}

function mapTrack(value = '') {
  const text = normalizeString(value);
  if (!text || text === 'none' || text === '해당없음' || text === '해당 없음') return 'none';
  if (text.includes('part') || text.includes('파트')) return 'partTime';
  if (text.includes('full') || text.includes('풀')) return 'fullTime';
  return 'none';
}

function mapCourse(value = '', group = '') {
  const text = normalizeString(value);
  const compact = text.replace(/[\s_-]+/g, '');
  if (text.includes('교수') || text === 'professor' || text === 'faculty') return 'professor';
  if (text.includes('박사후') || text.includes('postdoc') || text.includes('postdoctoral')) return 'postdoc';
  // Older records used a separate post-completion category. Treat those values
  // as the regular Ph.D. course so legacy data remains visible after its removal.
  if (compact === 'phdcompleted' || compact.includes('박사수료') || compact.includes('수료후연구생') || compact.includes('postcompletion') || compact.includes('courseworkcompleted') || text === 'abd') return 'phd';
  if (text.includes('학부연구생') || text.includes('undergrad') || text.includes('intern') || text.includes('researcher') || text.includes('학생연구원')) return 'undergrad';
  if (text.includes('졸업') || text === 'alumni') return 'alumni';
  if (text.includes('박사') || text === 'phd' || text === 'ph.d') return 'phd';
  if (text.includes('석사') || text === 'ms' || text === 'm.s' || text === 'master') return 'ms';
  if (group === 'pi') return 'professor';
  if (group === 'researchProfessor') return 'postdoc';
  if (group === 'studentResearcher') return 'undergrad';
  if (group === 'alumni') return 'alumni';
  return 'ms';
}

function mapGroup(value = '', status = '', course = '') {
  const text = normalizeString(value);
  const courseText = normalizeString(course);
  if (status === 'alumni') return 'alumni';
  if (['pi', 'principalinvestigator', 'principal-investigator'].includes(text) || text.includes('연구책임') || text.includes('지도교수')) return 'pi';
  if (['researchprofessor','research-professor','postdoc','postdoctoral'].includes(text) || text.includes('research professor') || text.includes('연구교수') || text.includes('박사후')) return 'researchProfessor';
  if (['studentresearcher','student-researcher','researchintern','undergraduateresearcher'].includes(text) || text.includes('research intern') || text.includes('intern') || text.includes('학부연구생') || text.includes('학생연구원')) return 'studentResearcher';
  if (text.includes('alumni') || text.includes('졸업')) return 'alumni';
  if (courseText.includes('professor') || courseText.includes('교수')) return 'pi';
  if (courseText.includes('postdoc') || courseText.includes('박사후')) return 'researchProfessor';
  if (courseText.includes('undergrad') || courseText.includes('intern') || courseText.includes('학부연구생') || courseText.includes('학생연구원')) return 'studentResearcher';
  return 'graduateStudent';
}



function mapProjectLeadRole(value = '') {
  const text = normalizeString(value);
  if (!text || text === 'principalinvestigator' || text === 'principal-investigator' || text === '연구책임자') return 'leadInstitutionInvestigator';
  if (text === 'leadinstitutioninvestigator' || text === 'lead-institution-investigator' || text === '주관책임자' || text === '주관연구책임자') return 'leadInstitutionInvestigator';
  if (text === 'coprincipalinvestigator' || text === 'co-principal-investigator' || text === '공동연구책임자') return 'coPrincipalInvestigator';
  return 'leadInstitutionInvestigator';
}

function parseExperienceEntries(value = '') {
  const rawLines = String(value || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const segments = rawLines.flatMap((line) => {
    if (/\|/.test(line)) return [line];
    return line.split(/\s+[·•]\s+/).map((chunk) => chunk.trim()).filter(Boolean);
  });
  return segments.map((segment) => {
    const pipeMatch = segment.match(/^([^|]+)\|\s*(.+)$/);
    if (pipeMatch) {
      return { period: pipeMatch[1].trim(), detail: pipeMatch[2].trim() };
    }
    const parenMatch = segment.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
    if (parenMatch) {
      return { period: parenMatch[2].trim(), detail: parenMatch[1].trim() };
    }
    return { period: '', detail: segment.trim() };
  }).filter((entry) => entry.period || entry.detail);
}

function normalizeExperienceEntries(entries = []) {
  return (Array.isArray(entries) ? entries : []).map((entry) => {
    const detail = String(entry?.detail || '').trim();
    const detailKr = String(entry?.detailKr || detail || '').trim();
    const detailEn = String(entry?.detailEn || detail || '').trim();
    return {
      period: String(entry?.period || '').trim(),
      detailKr,
      detailEn,
      detail: detail || detailKr || detailEn
    };
  }).filter((entry) => entry.period || entry.detailKr || entry.detailEn || entry.detail);
}


function normalizeProjectLinks(items = []) {
  return (Array.isArray(items) ? items : []).map((entry) => {
    if (typeof entry === 'string') {
      return {
        projectId: String(entry).trim(),
        title: '',
        titleKr: '',
        titleEn: '',
        period: '',
        status: 'ongoing'
      };
    }
    return {
      projectId: String(entry?.projectId || entry?.id || '').trim(),
      title: String(entry?.title || entry?.titleKr || entry?.titleEn || '').trim(),
      titleKr: String(entry?.titleKr || entry?.title || '').trim(),
      titleEn: String(entry?.titleEn || entry?.title || '').trim(),
      period: String(entry?.period || '').trim(),
      status: String(entry?.status || 'ongoing').trim() || 'ongoing'
    };
  }).filter((entry) => entry.projectId || entry.title || entry.titleKr || entry.titleEn);
}

function inferPublicationIndexing(journal = '') {
  const name = normalizeString(journal);
  if (!name) return '';
  const scieKeywords = [
    'horticultural science and technology'
  ];
  const kciKeywords = [
    'journal of bio-environment control',
    'the korean society for bio-environment control',
    'horticulture journal'
  ];
  if (scieKeywords.some((keyword) => name.includes(keyword))) return 'SCI(E)';
  if (kciKeywords.some((keyword) => name.includes(keyword))) return 'KCI';
  return 'SCI(E)';
}

export function normalizeMember(item = {}, options = {}) {
  const preserveMissing = Boolean(options.preserveMissing);
  const courseSource = item.course || item.degree || '';
  const trackSource = item.track || item.degree || '';
  const explicitStatus = hasExplicitKey(item, 'status') ? mapStatus(item.status) : undefined;
  const explicitCourse = (hasExplicitKey(item, 'course') || hasExplicitKey(item, 'degree')) ? mapCourse(courseSource, item.group || '') : undefined;
  const explicitGroup = hasExplicitKey(item, 'group') ? mapGroup(item.group, explicitStatus || '', explicitCourse || courseSource || '') : undefined;
  const explicitTrack = (hasExplicitKey(item, 'track') || hasExplicitKey(item, 'degree')) ? mapTrack(trackSource) : undefined;

  const status = preserveMissing ? explicitStatus : (explicitStatus || 'enrolled');
  const group = preserveMissing
    ? (explicitGroup || (status === 'alumni' ? 'alumni' : undefined))
    : mapGroup(item.group, status || 'enrolled', explicitCourse || courseSource || '');
  const course = preserveMissing ? explicitCourse : mapCourse(item.course || item.degree || '', group || '');
  let track = preserveMissing ? explicitTrack : mapTrack(item.track || '');
  // Graduate roster sections are full-time or part-time. Older and incomplete
  // records without a track should still be visible instead of falling between
  // both sections.
  if (group === 'graduateStudent' && ['phd', 'ms'].includes(course) && track !== 'partTime' && (!preserveMissing || explicitTrack !== undefined)) {
    track = 'fullTime';
  }
  const enrolledCourse = hasExplicitKey(item, 'enrolledCourse')
    ? mapCourse(item.enrolledCourse, item.enrolledGroup || group || '')
    : course;
  const sortOrder = hasExplicitKey(item, 'sortOrder') ? Number(item.sortOrder) : (preserveMissing ? undefined : 999);

  return {
    id: item.id || (!preserveMissing ? slugify(item.name || crypto.randomUUID()) : undefined),
    name: item.name || item.nameEn || item.nameKr || '',
    nameKr: item.nameKr || '',
    nameEn: item.nameEn || '',
    group,
    track,
    course,
    email: item.email || '',
    bio: item.bio || item.bioKr || item.bioEn || '',
    bioKr: item.bioKr || item.bio || '',
    bioEn: item.bioEn || item.bio || '',
    education: item.education || '',
    experience: item.experience || item.experienceKr || item.experienceEn || '',
    experienceKr: item.experienceKr || item.experience || '',
    experienceEn: item.experienceEn || item.experience || '',
    experienceEntries: Array.isArray(item.experienceEntries)
      ? normalizeExperienceEntries(item.experienceEntries)
      : Array.isArray(item.experienceHistory)
        ? normalizeExperienceEntries(item.experienceHistory)
        : (hasExplicitKey(item, 'experience') || hasExplicitKey(item, 'experienceKr') || hasExplicitKey(item, 'experienceEn')
          ? parseExperienceEntries(item.experience || item.experienceKr || item.experienceEn || '')
          : (preserveMissing ? undefined : parseExperienceEntries(item.experience || item.experienceKr || item.experienceEn || ''))),
    researchInterest: item.researchInterest || item.researchInterestKr || item.researchInterestEn || '',
    researchInterestKr: item.researchInterestKr || item.researchInterest || '',
    researchInterestEn: item.researchInterestEn || item.researchInterest || '',
    bachelorsSchoolKr: item.bachelorsSchoolKr || '',
    bachelorsSchoolEn: item.bachelorsSchoolEn || item.bachelorsSchool || '',
    bachelorsMajorKr: item.bachelorsMajorKr || '',
    bachelorsMajorEn: item.bachelorsMajorEn || item.bachelorsMajor || '',
    mastersSchoolKr: item.mastersSchoolKr || '',
    mastersSchoolEn: item.mastersSchoolEn || item.mastersSchool || '',
    mastersMajorKr: item.mastersMajorKr || '',
    mastersMajorEn: item.mastersMajorEn || item.mastersMajor || '',
    doctoralSchoolKr: item.doctoralSchoolKr || '',
    doctoralSchoolEn: item.doctoralSchoolEn || item.doctoralSchool || '',
    doctoralMajorKr: item.doctoralMajorKr || '',
    doctoralMajorEn: item.doctoralMajorEn || item.doctoralMajor || '',
    bachelorsSchool: item.bachelorsSchool || item.bachelorsSchoolEn || item.bachelorsSchoolKr || '',
    bachelorsMajor: item.bachelorsMajor || item.bachelorsMajorEn || item.bachelorsMajorKr || '',
    mastersSchool: item.mastersSchool || item.mastersSchoolEn || item.mastersSchoolKr || '',
    mastersMajor: item.mastersMajor || item.mastersMajorEn || item.mastersMajorKr || '',
    doctoralSchool: item.doctoralSchool || item.doctoralSchoolEn || item.doctoralSchoolKr || '',
    doctoralMajor: item.doctoralMajor || item.doctoralMajorEn || item.doctoralMajorKr || '',
    coursesInfo: item.coursesInfo || item.courseInfo || '',
    relatedProjects: item.relatedProjects || '',
    projectLinks: Array.isArray(item.projectLinks) ? normalizeProjectLinks(item.projectLinks) : (preserveMissing ? undefined : []),
    authorshipNote: item.authorshipNote || '',
    publicationLinks: Array.isArray(item.publicationLinks) ? item.publicationLinks : (preserveMissing ? undefined : []),
    courseSchedule: Array.isArray(item.courseSchedule) ? item.courseSchedule.map((entry) => ({
      day: entry?.day || '',
      time: entry?.time || '',
      courseName: entry?.courseName || '',
      credits: entry?.credits || '',
      description: entry?.description || ''
    })) : (preserveMissing ? undefined : []),
    currentPosition: item.currentPosition || item.currentPositionKr || item.currentPositionEn || item.employment || '',
    currentPositionKr: item.currentPositionKr || item.currentPosition || item.employment || '',
    currentPositionEn: item.currentPositionEn || item.currentPosition || item.employment || '',
    status,
    graduationYear: item.graduationYear || '',
    startYear: item.startYear || item.admissionYear || item.entranceYear || item.entryYear || item.enrollmentYear || item.enterYear || item.startTerm || item.admissionTerm || item.entranceTerm || item.entryTerm || item.enrollmentTerm || item.startDate || item.admissionDate || item.entranceDate || item.entryDate || '',
    startSemester: item.startSemester || item.admissionSemester || item.entranceSemester || item.entrySemester || item.enrollmentSemester || item.enterSemester || item.semester || item.startTerm || item.admissionTerm || item.entranceTerm || item.entryTerm || item.enrollmentTerm || item.startSeason || item.admissionSeason || item.entranceSeason || item.entrySeason || item.startDate || item.admissionDate || item.entranceDate || item.entryDate || '',
    enrolledGroup: item.enrolledGroup || group || '',
    enrolledCourse: enrolledCourse || '',
    enrolledTrack: item.enrolledTrack || track || '',
    sortOrder,
    photoUrl: item.photoUrl || item.image || '',
    photoPath: item.photoPath || '',
    photoRemoved: Boolean(item.photoRemoved),
    restoreGroup: item.restoreGroup || '',
    restoreCourse: item.restoreCourse || '',
    restoreTrack: item.restoreTrack || '',
    deleted: item.deleted === true,
    deletedAt: item.deletedAt || '',
    purgeAfterAt: item.purgeAfterAt || '',
    trashExpired: item.trashExpired === true,
    createdAt: item.createdAt || undefined,
    updatedAt: item.updatedAt || undefined
  };
}

export function normalizeProject(item = {}, options = {}) {
  const preserveMissing = Boolean(options.preserveMissing);
  const explicitStatus = hasExplicitKey(item, 'status')
    ? (normalizeString(item.status).includes('complete') || normalizeString(item.status).includes('종료') ? 'completed' : 'ongoing')
    : undefined;
  const sortOrder = hasExplicitKey(item, 'sortOrder') ? Number(item.sortOrder) : (preserveMissing ? undefined : 999);
  const tags = Array.isArray(item.tags)
    ? item.tags
    : hasExplicitKey(item, 'tags')
      ? String(item.tags || '').split(',').map((tag) => tag.trim()).filter(Boolean)
      : (preserveMissing ? undefined : []);
  const period = normalizeProjectPeriod(item.period || '');
  const year = item.year || extractYear(period);
  const titleKr = item.titleKr || item.title || '';
  const titleEn = item.titleEn || item.title || '';
  const descriptionKr = item.descriptionKr || item.description || item.desc || '';
  const descriptionEn = item.descriptionEn || item.description || item.desc || '';
  const tagsKr = Array.isArray(item.tagsKr)
    ? item.tagsKr
    : hasExplicitKey(item, 'tagsKr')
      ? String(item.tagsKr || '').split(',').map((tag) => tag.trim()).filter(Boolean)
      : (preserveMissing ? undefined : []);
  const tagsEn = Array.isArray(item.tagsEn)
    ? item.tagsEn
    : hasExplicitKey(item, 'tagsEn')
      ? String(item.tagsEn || '').split(',').map((tag) => tag.trim()).filter(Boolean)
      : (preserveMissing ? undefined : []);
  const leadRole = hasExplicitKey(item, 'leadRole') ? mapProjectLeadRole(item.leadRole) : (preserveMissing ? undefined : 'leadInstitutionInvestigator');
  const figureAspect = hasExplicitKey(item, 'figureAspect') ? (item.figureAspect || '16:9') : (preserveMissing ? undefined : '16:9');
  return {
    id: item.id || (!preserveMissing ? slugify(titleKr || titleEn || item.title || crypto.randomUUID()) : undefined),
    title: item.title || titleKr || titleEn || '',
    titleKr,
    titleEn,
    description: item.description || item.desc || descriptionKr || descriptionEn || '',
    descriptionKr,
    descriptionEn,
    status: preserveMissing ? explicitStatus : (explicitStatus || 'ongoing'),
    period,
    year,
    leadRole,
    principalInvestigatorId: item.principalInvestigatorId || item.piId || '',
    principalInvestigator: item.principalInvestigator || item.pi || '',
    principalInvestigatorKr: item.principalInvestigatorKr || '',
    principalInvestigatorEn: item.principalInvestigatorEn || '',
    figureUrl: item.figureUrl || item.imageUrl || '',
    figurePath: item.figurePath || '',
    figureAspect,
    tags,
    tagsKr,
    tagsEn,
    sortOrder,
    deleted: item.deleted === true,
    deletedAt: item.deletedAt || '',
    purgeAfterAt: item.purgeAfterAt || '',
    trashExpired: item.trashExpired === true,
    createdAt: item.createdAt || undefined,
    updatedAt: item.updatedAt || undefined
  };
}

export function normalizePublication(item = {}, options = {}) {
  const preserveMissing = Boolean(options.preserveMissing);
  const sortOrder = hasExplicitKey(item, 'sortOrder') ? Number(item.sortOrder) : (preserveMissing ? undefined : 999);
  const inferredIndexing = inferPublicationIndexing(item.journal || '');
  const year = derivePublicationYear(item);
  const month = derivePublicationMonth(item);
  const doi = normalizeDoiValue(item.doi || '');
  return {
    id: item.id || (!preserveMissing ? slugify(`${year || ''}-${item.title || crypto.randomUUID()}`) : undefined),
    title: item.title || '',
    authors: item.authors || '',
    journal: item.journal || '',
    year,
    month,
    doi,
    url: item.url || '',
    abstract: item.abstract || '',
    ...(Array.isArray(item.memberLinks) ? { memberLinks: item.memberLinks.filter((link) => link && typeof link === 'object') } : {}),
    indexing: publicationIndexingLabel(item.indexing || inferredIndexing || '', 'kr') || '',
    sortOrder,
    deleted: item.deleted === true,
    deletedAt: item.deletedAt || '',
    purgeAfterAt: item.purgeAfterAt || '',
    trashExpired: item.trashExpired === true,
    createdAt: item.createdAt || undefined,
    updatedAt: item.updatedAt || undefined
  };
}


function normalizeBoardCategory(value = '') {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return 'notice';
  if (['notice', '공지'].includes(raw)) return 'other';
  if (['equipment', 'equipmentintro', 'equipment-intro', 'lab-equipment', 'labequipment', 'news', '소식', '실험실 장비 목록', '실험실장비목록'].includes(raw)) return 'equipment';
  if (['conference', 'poster', 'oral', '학회', '포스터', '구두'].includes(raw)) return 'conference';
  if (['workshop', 'seminar', '워크숍', '워크샵', '세미나'].includes(raw)) return 'workshop';
  if (['other', 'misc', '기타'].includes(raw)) return 'other';
  return raw;
}

export function normalizeBoardPost(item = {}, options = {}) {
  const preserveMissing = Boolean(options.preserveMissing);
  const imageUrls = (Array.isArray(item.imageUrls) ? item.imageUrls : Array.isArray(item.images) ? item.images : [item.imageUrl || ''])
    .filter(Boolean)
    .map((value) => String(value));
  const imagePaths = (Array.isArray(item.imagePaths) ? item.imagePaths : [item.imagePath || ''])
    .filter(Boolean)
    .map((value) => String(value));
  return {
    id: item.id || (!preserveMissing ? slugify(item.title || crypto.randomUUID()) : undefined),
    category: normalizeBoardCategory(item.category),
    title: item.title || '',
    description: item.description || item.body || '',
    linkUrl: item.linkUrl || item.url || '',
    youtubeUrl: item.youtubeUrl || item.videoUrl || '',
    imageUrl: imageUrls[0] || '',
    imageUrls,
    imagePath: imagePaths[0] || item.imagePath || '',
    imagePaths,
    date: item.date || '',
    deleted: item.deleted === true,
    deletedAt: item.deletedAt || '',
    purgeAfterAt: item.purgeAfterAt || '',
    trashExpired: item.trashExpired === true,
    createdAt: item.createdAt || undefined,
    updatedAt: item.updatedAt || undefined
  };
}

function preserveLegacyMemberGroup(previous, remoteRaw = {}, merged) {
  if (!previous) return merged;
  const remoteGroup = normalizeString(remoteRaw.group);
  const remoteCourse = normalizeString(remoteRaw.course || remoteRaw.degree);
  if (['pi', 'researchProfessor', 'studentResearcher'].includes(previous.group)) {
    const weakGroup = !remoteGroup || remoteGroup === 'graduatestudent' || remoteGroup === 'graduate student';
    const weakCourse = !remoteCourse || ['ms', 'm.s', 'm.s.', 'master'].includes(remoteCourse);
    if (weakGroup) merged.group = previous.group;
    if (weakCourse) merged.course = previous.course;
    if (!hasExplicitKey(remoteRaw, 'track')) merged.track = previous.track;
  }
  const explicitPhotoRemoval = remoteRaw.photoRemoved === true || (Object.prototype.hasOwnProperty.call(remoteRaw, 'photoUrl') && remoteRaw.photoUrl === '');
  if (explicitPhotoRemoval) {
    merged.photoUrl = '';
    merged.photoPath = '';
  } else if (!hasMeaningfulValue(remoteRaw.photoUrl) && !hasMeaningfulValue(remoteRaw.image)) {
    merged.photoUrl = previous.photoUrl;
  }
  return merged;
}

function mergeBySemanticKey(fallbackItems = [], remoteItems = [], normalizer, keyGetter, mergeResolver) {
  const map = new Map();
  fallbackItems.map((item) => normalizer(item)).forEach((item) => {
    const key = keyGetter(item);
    if (key) map.set(key, item);
  });
  remoteItems.forEach((rawItem) => {
    const normalizedRemote = normalizer(rawItem, { preserveMissing: true });
    const key = keyGetter(normalizedRemote);
    if (!key) return;
    const previous = map.get(key);
    const merged = previous ? mergeObjects(previous, normalizedRemote) : normalizer(rawItem);
    map.set(key, mergeResolver ? mergeResolver(previous, rawItem, merged) : merged);
  });
  return Array.from(map.values());
}

export function mergeMembers(fallbackItems = [], remoteItems = []) {
  return mergeBySemanticKey(fallbackItems, remoteItems, normalizeMember, memberSemanticKey, preserveLegacyMemberGroup);
}

export function mergeProjects(fallbackItems = [], remoteItems = []) {
  return mergeBySemanticKey(fallbackItems, remoteItems, normalizeProject, projectSemanticKey);
}

export function mergePublications(fallbackItems = [], remoteItems = []) {
  return mergeBySemanticKey(fallbackItems, remoteItems, normalizePublication, publicationSemanticKey);
}

export function mergeBoardPosts(fallbackItems = [], remoteItems = []) {
  return mergeBySemanticKey(fallbackItems, remoteItems, normalizeBoardPost, boardSemanticKey);
}

const GROUP_ORDER = { pi: 0, researchProfessor: 1, graduateStudent: 2, studentResearcher: 3, alumni: 4 };
const TRACK_ORDER = { fullTime: 0, partTime: 1, none: 2 };
const COURSE_ORDER = { professor: 0, postdoc: 1, phd: 2, ms: 3, undergrad: 4, alumni: 5 };

function yearValue(value = '') {
  const match = String(value).match(/(?:19|20)\d{2}/);
  return match ? Number(match[0]) : 0;
}

export function sortMembers(items = [], date = new Date()) {
  const memberName = (item = {}) => String(item.nameKr || item.nameEn || item.name || '').trim();
  const memberYearValue = (item = {}) => {
    const year = yearValue(item.startYear);
    if (!year) return 0;
    const current = new Date().getFullYear();
    const diff = current - year + 1;
    return diff > 0 ? diff : 0;
  };

  return [...items]
    .map((item) => normalizeMember(item))
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'enrolled' ? -1 : 1;
      if (a.status === 'alumni') {
        const byYear = yearValue(b.graduationYear) - yearValue(a.graduationYear);
        if (byYear) return byYear;
        return memberName(a).localeCompare(memberName(b), 'ko');
      }
      const byGroup = (GROUP_ORDER[a.group] ?? 99) - (GROUP_ORDER[b.group] ?? 99);
      if (byGroup) return byGroup;
      const byCourse = (COURSE_ORDER[a.course] ?? 99) - (COURSE_ORDER[b.course] ?? 99);
      if (byCourse) return byCourse;
      const byTrack = (TRACK_ORDER[a.track] ?? 99) - (TRACK_ORDER[b.track] ?? 99);
      if (byTrack) return byTrack;
      const bySemester = memberTotalSemesters(b, date) - memberTotalSemesters(a, date);
      if (bySemester) return bySemester;
      const byMemberYear = memberYearValue(b) - memberYearValue(a);
      if (byMemberYear) return byMemberYear;
      const byName = memberName(a).localeCompare(memberName(b), 'ko');
      if (byName) return byName;
      const bySort = (a.sortOrder ?? 999) - (b.sortOrder ?? 999);
      if (bySort) return bySort;
      const byStart = yearValue(a.startYear) - yearValue(b.startYear);
      if (byStart) return byStart;
      return String(a.id || '').localeCompare(String(b.id || ''), 'en');
    });
}

export function sortProjects(items = []) {
  return [...items]
    .map((item) => normalizeProject(item))
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'ongoing' ? -1 : 1;
      const byYear = yearValue(b.year || b.period) - yearValue(a.year || a.period);
      if (byYear) return byYear;
      const bySort = (a.sortOrder ?? 999) - (b.sortOrder ?? 999);
      if (bySort) return bySort;
      return a.title.localeCompare(b.title, 'en');
    });
}

export function sortPublications(items = []) {
  return [...items]
    .map((item) => normalizePublication(item))
    .sort((a, b) => {
      const byYear = yearValue(b.year) - yearValue(a.year);
      if (byYear) return byYear;
      const byMonth = Number(b.month || 0) - Number(a.month || 0);
      if (byMonth) return byMonth;
      const byAuthors = String(a.authors || '').localeCompare(String(b.authors || ''), 'en', { sensitivity: 'base' });
      if (byAuthors) return byAuthors;
      return String(a.title || '').localeCompare(String(b.title || ''), 'en', { sensitivity: 'base' });
    });
}

export function sortBoardPosts(items = []) {
  return [...items]
    .map((item) => normalizeBoardPost(item))
    .sort((a, b) => {
      const byDate = toTimeValue(b.date) - toTimeValue(a.date);
      if (byDate) return byDate;
      const byDateYear = yearValue(b.date) - yearValue(a.date);
      if (byDateYear) return byDateYear;
      return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
    });
}

export function isActiveItem(item = {}) {
  return item?.deleted !== true;
}

export function lastUpdated(items = [], fallback) {
  const max = items.reduce((acc, item) => Math.max(acc, toTimeValue(item.updatedAt), toTimeValue(item.createdAt)), 0);
  return max || fallback;
}

export function resolvePublicationLink(item = {}) {
  if (item.url) return item.url;
  const doi = normalizeDoiValue(item.doi || '');
  if (!doi) return '';
  return /^https?:/i.test(doi) ? doi : `https://doi.org/${doi}`;
}

export function memberStatusLabel(member, lang = 'kr') {
  if (lang === 'en') return member.status === 'alumni' ? 'Alumni' : 'Enrolled';
  return member.status === 'alumni' ? '졸업' : '재학중';
}

export function memberGroupLabel(group, lang = 'kr') {
  const map = {
    pi: { kr: '지도교수', en: 'Advisor / Professor' },
    researchProfessor: { kr: '연구교수 / 박사후연구원', en: 'Research Professor / Postdoc' },
    graduateStudent: { kr: '대학원생', en: 'Graduate Student' },
    studentResearcher: { kr: '학부연구생', en: 'Undergraduate Researcher' },
    alumni: { kr: '졸업생', en: 'Alumni' }
  };
  return map[group]?.[lang] || group;
}

export function memberTrackLabel(track, lang = 'kr') {
  const map = {
    fullTime: { kr: '풀타임', en: 'Full-time' },
    partTime: { kr: '파트타임', en: 'Part-time' },
    none: { kr: '', en: '' }
  };
  return map[track]?.[lang] || '';
}

export function memberCourseLabel(course, lang = 'kr') {
  const map = {
    professor: { kr: '교수', en: 'Professor' },
    postdoc: { kr: '박사후연구원', en: 'Postdoc' },
    phd: { kr: '박사과정', en: 'Ph.D.' },
    ms: { kr: '석사과정', en: 'M.S.' },
    undergrad: { kr: '학부연구생', en: 'Undergraduate Researcher' },
    alumni: { kr: '졸업생', en: 'Alumni' }
  };
  return map[course]?.[lang] || course;
}

export function projectStatusLabel(status, lang = 'kr') {
  if (lang === 'en') return status === 'completed' ? 'Archived' : 'In progress';
  return status === 'completed' ? '종료' : '진행중';
}

export function publicationIndexingLabel(indexing = '', lang = 'kr') {
  const normalized = normalizeString(indexing).toUpperCase().replace(/\s+/g, '');
  if (!normalized) return '';
  if (['SCI', 'SCIE', 'SCI(E)', 'SCI(E'].includes(normalized)) return 'SCI(E)';
  if (normalized === 'ESCI') return 'ESCI';
  if (normalized === 'KCI') return 'KCI';
  return normalized;
}

function normalizeSemesterValue(value = '') {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';

  // Admin form values and older Firestore values can appear as "1", "1학기",
  // "Spring", "전기", "2학기", "Fall", "후기", etc.
  if (/\b2\b/.test(raw) || raw.includes('2학기') || raw.includes('fall') || raw.includes('second') || raw.includes('autumn') || raw.includes('후기') || raw.includes('후반')) return '2';
  if (/\b1\b/.test(raw) || raw.includes('1학기') || raw.includes('spring') || raw.includes('first') || raw.includes('전기') || raw.includes('전반')) return '1';

  // Fallback for compact strings such as "semester2" or "term1".
  if (raw.includes('2')) return '2';
  if (raw.includes('1')) return '1';
  return '';
}

function memberSemesterLabel(value = '', lang = 'kr') {
  const normalized = normalizeSemesterValue(value);
  if (!normalized) return '';
  if (lang === 'en') return normalized === '1' ? 'Spring admission' : 'Fall admission';
  return `${normalized}학기 입학`;
}

function currentAcademicTerm(date = new Date()) {
  const month = date.getMonth() + 1;
  const calendarYear = date.getFullYear();
  if (month <= 2) return { year: calendarYear - 1, semester: 2 };
  if (month <= 8) return { year: calendarYear, semester: 1 };
  return { year: calendarYear, semester: 2 };
}

function admissionTermLabel(year, semester, lang = 'kr') {
  if (!year || !semester) return memberSemesterLabel(semester, lang);
  if (lang === 'en') return `${year} ${semester === 1 ? 'Spring' : 'Fall'} admission`;
  return `${year}년 ${semester}학기 입학`;
}

function extractAcademicStartYear(member = {}) {
  const candidates = [
    member.startYear,
    member.admissionYear,
    member.entranceYear,
    member.entryYear,
    member.enrollmentYear,
    member.enterYear,
    member.startTerm,
    member.admissionTerm,
    member.entranceTerm,
    member.entryTerm,
    member.enrollmentTerm,
    member.startDate,
    member.admissionDate,
    member.entranceDate,
    member.entryDate
  ];
  for (const candidate of candidates) {
    const match = String(candidate || '').match(/(?:19|20)\d{2}/);
    if (match) return Number(match[0]);
  }
  return 0;
}

function extractAcademicStartSemester(member = {}) {
  const candidates = [
    member.startSemester,
    member.admissionSemester,
    member.entranceSemester,
    member.entrySemester,
    member.enrollmentSemester,
    member.enterSemester,
    member.semester,
    member.startTerm,
    member.admissionTerm,
    member.entranceTerm,
    member.entryTerm,
    member.enrollmentTerm,
    member.startSeason,
    member.admissionSeason,
    member.entranceSeason,
    member.entrySeason
  ];
  for (const candidate of candidates) {
    const normalized = normalizeSemesterValue(candidate);
    if (normalized) return Number(normalized);
  }

  // If an exact admission date exists, infer the admission semester from its month.
  const dateSource = [member.startDate, member.admissionDate, member.entranceDate, member.entryDate].find((value) => String(value || '').trim());
  const dateMatch = String(dateSource || '').match(/(?:19|20)\d{2}[-./년\s]+(\d{1,2})/);
  if (dateMatch) {
    const month = Number(dateMatch[1]);
    if (month >= 3 && month <= 8) return 1;
    if (month >= 9 && month <= 12) return 2;
    if (month === 1 || month === 2) return 2;
  }

  return 0;
}

function shouldShowAcademicProgress(member = {}) {
  const group = String(member.group || '').toLowerCase();
  const course = String(member.course || '').toLowerCase();
  const status = String(member.status || '').toLowerCase();

  if (status === 'alumni' || group === 'alumni' || course === 'alumni') return false;
  if (group === 'pi' || group === 'researchprofessor') return false;
  if (course === 'professor' || course === 'postdoc') return false;
  if (course === 'phdcompleted') return false;

  return group === 'graduatestudent'
    || group === 'studentresearcher'
    || ['phd', 'doctoral', 'doctor', 'phdcompleted', 'ms', 'masters', 'master', 'undergrad', 'undergraduate'].includes(course);
}

function activeAcademicStandingLabel(member = {}, startYear, startSemester, lang = 'kr') {
  if (!shouldShowAcademicProgress(member) || !startYear || !startSemester) return '';

  const totalSemesters = memberTotalSemesters(member);
  if (totalSemesters < 1) return '';

  const nthYear = Math.ceil(totalSemesters / 2);
  const semesterInYear = totalSemesters % 2 === 1 ? 1 : 2;

  if (lang === 'en') {
    return `Year ${nthYear} Semester ${semesterInYear} (${totalSemesters} semesters total)`;
  }

  return `${nthYear}년차 ${semesterInYear}학기 (총 ${totalSemesters}학기)`;
}

export function memberTotalSemesters(member = {}, date = new Date()) {
  if (!shouldShowAcademicProgress(member)) return 0;
  const year = extractAcademicStartYear(member);
  const semester = extractAcademicStartSemester(member);
  if (!year || !semester) return 0;
  const current = currentAcademicTerm(date);
  return Math.max(0, (current.year - year) * 2 + current.semester - semester + 1);
}


export function memberYearLabel(member = {}, lang = 'kr') {
  // Show academic progress only for students.
  // PI, research professors, postdocs, and alumni are intentionally excluded.
  if (!shouldShowAcademicProgress(member)) return '';

  const startYear = extractAcademicStartYear(member);
  const startSemester = extractAcademicStartSemester(member);
  const academicStanding = activeAcademicStandingLabel(member, startYear, startSemester, lang);
  if (academicStanding) return academicStanding;

  // No short "N년차" fallback: the site now uses the precise
  // "N년차 M학기 (총 X학기)" format only when semester data exists.
  return '';
}

const GLASS_SURFACE_SELECTOR = [
  '.site-header',
  '.admin-topbar',
  '.filter-field input',
  '.admin-search-field input',
  '.admin-tabs',
  '.site-modal__dialog',
  '.admin-editor-modal[role="dialog"]',
  '.admin-dialog__panel'
].join(',');

const GLASS_CONTROL_SELECTOR = [
  '.site-nav a',
  '.admin-topbar-links a',
  '.admin-topbar-auth .button',
  '.lang-link',
  '.icon-button',
  '.menu-toggle',
  '.button.secondary',
  '.small-button',
  '.admin-tab',
  '.admin-subtab',
  '.member-editor-tab',
  '.site-modal__close'
].join(',');

function glassElements(node, selector) {
  if (!(node instanceof Element) && !(node instanceof Document)) return [];
  const elements = [];
  if (node instanceof Element && node.matches(selector)) elements.push(node);
  elements.push(...node.querySelectorAll(selector));
  return elements;
}

/**
 * Applies one restrained Clear Glass interaction system to shared UI chrome.
 * Content cards are intentionally excluded so academic information remains crisp.
 */
export function setupAdaptiveGlass(root = document) {
  if (document.body.classList.contains('design-c')) return () => {};
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const reducedTransparency = window.matchMedia('(prefers-reduced-transparency: reduce)');
  let pointerFrame = 0;
  let pendingPointer = null;

  const resetPointer = (element) => {
    element.style.removeProperty('--glass-pointer-x');
    element.style.removeProperty('--glass-pointer-y');
    element.style.setProperty('--glass-pointer-alpha', '0');
    element.removeAttribute('data-glass-pressed');
  };

  const bindElement = (element, className) => {
    element.classList.add(className);
    if (element.dataset.glassBound === 'true') return;
    element.dataset.glassBound = 'true';

    element.addEventListener('pointermove', (event) => {
      if (!finePointer.matches || reducedTransparency.matches) return;
      pendingPointer = { element, clientX: event.clientX, clientY: event.clientY };
      if (pointerFrame) return;
      pointerFrame = window.requestAnimationFrame(() => {
        pointerFrame = 0;
        if (!pendingPointer) return;
        const { element: target, clientX, clientY } = pendingPointer;
        pendingPointer = null;
        const rect = target.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        target.style.setProperty('--glass-pointer-x', `${clientX - rect.left}px`);
        target.style.setProperty('--glass-pointer-y', `${clientY - rect.top}px`);
        target.style.setProperty('--glass-pointer-alpha', '1');
      });
    }, { passive: true });

    element.addEventListener('pointerdown', () => {
      element.setAttribute('data-glass-pressed', 'true');
    }, { passive: true });
    element.addEventListener('pointerup', () => element.removeAttribute('data-glass-pressed'), { passive: true });
    element.addEventListener('pointercancel', () => resetPointer(element), { passive: true });
    element.addEventListener('pointerleave', () => resetPointer(element), { passive: true });
  };

  const bindTree = (node) => {
    glassElements(node, GLASS_SURFACE_SELECTOR).forEach((element) => bindElement(element, 'glass-surface'));
    glassElements(node, GLASS_CONTROL_SELECTOR).forEach((element) => bindElement(element, 'glass-control'));
  };

  bindTree(root);
  const observer = new MutationObserver((records) => {
    records.forEach((record) => record.addedNodes.forEach((node) => bindTree(node)));
  });
  observer.observe(root === document ? document.documentElement : root, { childList: true, subtree: true });
  return () => observer.disconnect();
}

/** Keeps a floating surface visually anchored to the control that opened it. */
export function setSpatialOrigin(target, source) {
  if (!(target instanceof HTMLElement)) return;
  const targetRect = target.getBoundingClientRect();
  if (!(source instanceof Element) || !source.isConnected || !targetRect.width || !targetRect.height) {
    target.style.setProperty('--surface-origin-x', '50%');
    target.style.setProperty('--surface-origin-y', '50%');
    return;
  }
  const sourceRect = source.getBoundingClientRect();
  const x = Math.max(0, Math.min(targetRect.width, sourceRect.left + (sourceRect.width / 2) - targetRect.left));
  const y = Math.max(0, Math.min(targetRect.height, sourceRect.top + (sourceRect.height / 2) - targetRect.top));
  target.style.setProperty('--surface-origin-x', `${x}px`);
  target.style.setProperty('--surface-origin-y', `${y}px`);
}

export const ROLES = Object.freeze({
  STUDENT: 'student',
  ORGANIZER: 'organizer',
  VOLUNTEER: 'volunteer',
});

export const ROLE_HOME_PATHS = Object.freeze({
  [ROLES.STUDENT]: '/student',
  [ROLES.ORGANIZER]: '/organizer',
  [ROLES.VOLUNTEER]: '/volunteer',
});

export const ROLE_LABELS = Object.freeze({
  [ROLES.STUDENT]: 'Student',
  [ROLES.ORGANIZER]: 'Organizer',
  [ROLES.VOLUNTEER]: 'Volunteer',
});

export function getRoleHomePath(role) {
  return ROLE_HOME_PATHS[role] || '/unauthorized';
}

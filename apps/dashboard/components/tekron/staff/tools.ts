import {
  Activity,
  BadgeCheck,
  CalendarDays,
  CalendarRange,
  CircleDollarSign,
  ClipboardList,
  CodeXml,
  ContactRound,
  CreditCard,
  Gavel,
  Headphones,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  MonitorSmartphone,
  PanelsTopLeft,
  ScanLine,
  Shirt,
  Siren,
  Trophy,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

export const base = '/tekron/staff';
export type StaffAccess = { id: string; caps: Record<string, boolean>; roles: string[] };
export type StaffTool = { title: string; detail: string; href: string; icon: LucideIcon };
export function staffTools({ caps, roles }: StaffAccess): StaffTool[] {
  const tools: StaffTool[] = [];
  function add(path: string, title: string, icon: LucideIcon, detail: string, show = true) {
    if (show)
      tools.push({
        href: base + (path && !path.startsWith('#') ? '/' : '') + path,
        title,
        icon,
        detail,
      });
  }
  const core =
    roles.some((role) => ['SRC', 'SRC_1YR', 'SRC_2YR', 'HEAD', 'SUBHEAD', 'VOLUNTEER'].includes(role)) ||
    !!(caps['fest.ops'] || caps['dept.ops']);
  const group = 'Workspace';
  add('', 'Overview', LayoutDashboard, group);
  if (caps['fest.ops']) add('src', 'Command centre', PanelsTopLeft, group);
  else if (caps['staff.appoint_subhead']) add('head', 'Department', PanelsTopLeft, group);
  else if (caps['support.manage']) add('subhead', 'Workbench', PanelsTopLeft, group);
  else if (core || caps['checkin.perform'] || caps['swag.manage'])
    add('volunteer', 'My assignments', BadgeCheck, group);
  add('tasks', 'Tasks', ClipboardList, 'Work', core);
  add('shifts', 'Shifts', CalendarRange, 'Work', core);
  add('operations', 'Operations', Megaphone, 'Operations', core);
  add('incidents', 'Incidents', Siren, 'Operations', core);
  const event = 'Festival';
  add('events', 'Events', CalendarDays, event, !!caps['cms.manage']);
  add(
    'roster',
    'Staff roster',
    UsersRound,
    'People',
    !!(caps['staff.manage_dept'] || caps['dept.ops'] || caps['fest.ops']),
  );
  add('checkin', 'Gate scanner', ScanLine, event, !!caps['checkin.assigned']);
  add('checkin?mode=swag', 'Kit pickup', Shirt, event, !!caps['swag.manage']);
  add('desk', 'Participant desk', ContactRound, event, !!caps['cms.manage']);
  add('support', 'Support', LifeBuoy, 'Operations', !!caps['support.manage']);
  add('results', 'Results', Trophy, event, !!caps['results.publish']);
  add('hackathon', 'Hackathon', CodeXml, 'Competition', !!caps['hackathon.view_submissions']);
  add(
    'hackday',
    'Hack day',
    BadgeCheck,
    'Competition',
    !!(caps['hackathon.manage_meals'] || caps['hackathon.control_phase_timer']),
  );
  add('judging', 'Judging', Gavel, 'Competition', !!caps['hackathon.score_submission']);
  add('mentor', 'Mentor queue', Headphones, 'Competition', !!caps['hackathon.manage_mentor_queue']);
  add('payments', 'Payments', CreditCard, 'Finance', !!caps['payment.view_status']);
  add('refunds', 'Refunds', CircleDollarSign, 'Finance', !!caps['refund.view_history']);
  add('audit', 'Activity log', Activity, 'Administration', !!caps['audit.view']);
  add('sessions', 'My sessions', MonitorSmartphone, 'Administration');
  return tools;
}

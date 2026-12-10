export interface RelatedRoute {
  label: string;
  href: string;
}

export interface PortalRouteMeta {
  title: string;
  subtitle: string;
  category: string;
  isLiveForm?: boolean;
  printable?: boolean;
  related: RelatedRoute[];
}

const ROUTES: Record<string, PortalRouteMeta> = {
  // Campus & billboard
  'billboard.php': {
    title: 'Campus billboard',
    subtitle: 'Student and campus posts on Ouachita INFO.',
    category: 'My campus',
    related: [
      { label: 'Dashboard', href: '/info/p3/LANDINGPAGE.php?P3PROG=LANDINGPAGE' },
      { label: 'My billboard entries', href: '/info/p3/BILLBOARD1.php?type=Public&P3PROG=BILLBOARD1' },
    ],
  },
  'billboard1.php': {
    title: 'My billboard entries',
    subtitle: 'Create or edit your campus billboard posts.',
    category: 'My campus',
    isLiveForm: true,
    related: [{ label: 'Dashboard', href: '/info/p3/LANDINGPAGE.php?P3PROG=LANDINGPAGE' }],
  },
  'prepregister.php': {
    title: 'Online check-in',
    subtitle: 'Complete semester check-in steps before classes begin.',
    category: 'Registration',
    isLiveForm: true,
    related: [
      { label: 'Class schedule', href: '/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED' },
      { label: 'Pre-bill', href: '/info/p3/REGBILL.php?type=REGBILL&P3PROG=STU_PREBILL' },
    ],
  },
  'photoapt.php': {
    title: 'Yearbook photo appointments',
    subtitle: 'Pick or check your Ouachitonian portrait time slot.',
    category: 'My campus',
    isLiveForm: true,
    related: [{ label: 'Dashboard', href: '/info/p3/LANDINGPAGE.php?P3PROG=LANDINGPAGE' }],
  },

  // My info & accounts
  'sindrc.php': {
    title: 'Directory and menu preferences',
    subtitle: 'Choose what appears in the campus directory and portal menu.',
    category: 'My info',
    isLiveForm: true,
    related: [{ label: 'My profile', href: '/info/p3/STUPROFILE.php?P3PROG=STU_STUPROFILE' }],
  },
  'stu_oens.php': {
    title: 'OENS text alerts',
    subtitle: 'Manage your emergency text message number for campus alerts.',
    category: 'My info',
    isLiveForm: true,
    related: [{ label: 'My profile', href: '/info/p3/STUPROFILE.php?P3PROG=STU_STUPROFILE' }],
  },
  'stchgpw.php': {
    title: 'Change INFO password',
    subtitle: 'Update the password you use to sign in to Ouachita INFO.',
    category: 'My accounts',
    isLiveForm: true,
    related: [
      { label: 'Tigermail and Canvas account', href: '/info/p3/STSETPAS.php?P3PROG=STSETPAS' },
      { label: 'Parent portal settings', href: '/info/p3/PARPASS.php?P3PROG=STU_PARPASS' },
    ],
  },
  'stsetpas.php': {
    title: 'Tigermail and Canvas account',
    subtitle: 'Create or update your Office 365 and Canvas credentials.',
    category: 'My accounts',
    isLiveForm: true,
    related: [{ label: 'Change INFO password', href: '/info/p3/STCHGPW.php?P3PROG=STCHGPW' }],
  },
  'parpass.php': {
    title: 'Parent portal settings',
    subtitle: 'Control parent access and credentials for Ouachita INFO.',
    category: 'My accounts',
    isLiveForm: true,
    related: [{ label: 'Account balance', href: '/info/p3/FININFO.php?View=Student&P3PROG=STU_FININFO' }],
  },
  'w_stuaddr.php': {
    title: 'Change student address',
    subtitle: 'Update your mailing or permanent address with the Registrar.',
    category: 'Student',
    isLiveForm: true,
    related: [{ label: 'My profile', href: '/info/p3/STUPROFILE.php?P3PROG=STU_STUPROFILE' }],
  },

  // Forms
  'academic_change.php': {
    title: 'Academic change form',
    subtitle: 'Request a change to your major, minor, emphasis, or advisor.',
    category: 'Forms',
    isLiveForm: true,
    related: [
      { label: 'Degree plan', href: '/info/p3/DPLIST.php?P3PROG=STU_DPLIST' },
      { label: 'General academic', href: '/info/p3/GENACADEMIC.php?P3PROG=GENACADEMIC' },
    ],
  },
  'dropaddr.php': {
    title: 'Drop, add, or withdrawal request',
    subtitle: 'Submit a schedule change request for the current registration term.',
    category: 'Forms',
    isLiveForm: true,
    related: [
      { label: 'Class schedule', href: '/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED' },
      { label: 'Course listing', href: '/info/p3/CLASSSCHED.php?P3PROG=STU_CLASSSCHED' },
    ],
  },
  'gradeappeal.php': {
    title: 'Grade appeal',
    subtitle: 'Submit a formal grade appeal request.',
    category: 'Forms',
    isLiveForm: true,
    related: [
      { label: 'Grades', href: '/info/p3/GRADES.php?P3PROG=GRADES' },
      { label: 'Transcript', href: '/info/p3/STTRANS.php?P3PROG=STU_STTRANS' },
    ],
  },
  'clssub.php': {
    title: 'Course substitution form',
    subtitle: 'Request approval to substitute a course toward a degree requirement.',
    category: 'Forms',
    isLiveForm: true,
    related: [
      { label: 'SubSheet', href: '/info/p3/SUBSHEET.php?P3PROG=SUBSHEET' },
      { label: 'Degree plan', href: '/info/p3/DPLIST.php?P3PROG=STU_DPLIST' },
    ],
  },
  'reqsemvar.php': {
    title: 'Enrollment verification letter',
    subtitle: 'Request an official enrollment verification letter from the Registrar.',
    category: 'Forms',
    isLiveForm: true,
    related: [{ label: 'Class schedule', href: '/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED' }],
  },
  'requestimm.php': {
    title: 'Request immunization records',
    subtitle: 'Have your immunization records sent out from campus health services.',
    category: 'Forms',
    isLiveForm: true,
    related: [{ label: 'My profile', href: '/info/p3/STUPROFILE.php?P3PROG=STU_STUPROFILE' }],
  },
  'reqsogs.php': {
    title: 'Statement of good standing',
    subtitle: 'Request an official statement of good standing letter.',
    category: 'Forms',
    isLiveForm: true,
    related: [{ label: 'Transcript', href: '/info/p3/STTRANS.php?P3PROG=STU_STTRANS' }],
  },
  'saappl.php': {
    title: 'Study abroad application',
    subtitle: 'Apply for an OBU study abroad term through the Grant Center.',
    category: 'Forms',
    isLiveForm: true,
    related: [
      { label: 'Study abroad substitutions', href: '/info/p3/SACLSSUB.php?P3PROG=SACLSSUB' },
      { label: 'Degree plan', href: '/info/p3/DPLIST.php?P3PROG=STU_DPLIST' },
    ],
  },
  'traccess.php': {
    title: 'Transcript request',
    subtitle: 'Order an official Ouachita transcript.',
    category: 'Forms',
    isLiveForm: true,
    related: [{ label: 'Unofficial transcript', href: '/info/p3/STTRANS.php?P3PROG=STU_STTRANS' }],
  },
  'gradclassr.php': {
    title: 'Undergrad request for grad class',
    subtitle: 'Request permission to enroll in a graduate-level course.',
    category: 'Forms',
    isLiveForm: true,
    related: [
      { label: 'Course listing', href: '/info/p3/CLASSSCHED.php?P3PROG=STU_CLASSSCHED' },
      { label: 'Degree plan', href: '/info/p3/DPLIST.php?P3PROG=STU_DPLIST' },
    ],
  },
  'w_fil1098t.php': {
    title: '1098-T tax form',
    subtitle: 'View and print your IRS Form 1098-T tuition statement.',
    category: 'Financial',
    printable: true,
    related: [
      { label: 'Account balance', href: '/info/p3/FININFO.php?View=Student&P3PROG=STU_FININFO' },
      { label: 'Pre-bill', href: '/info/p3/REGBILL.php?type=REGBILL&P3PROG=STU_PREBILL' },
    ],
  },

  // Financial
  'awardletter.php': {
    title: 'Accept or decline loans',
    subtitle: 'Review and respond to offered student loans for the academic year.',
    category: 'Financial',
    isLiveForm: true,
    related: [
      { label: 'Financial aid offer', href: '/info/p3/FinAidOffer.php?inclhead=N&P3PROG=FINAIDOFFER' },
      { label: 'Pre-bill', href: '/info/p3/REGBILL.php?type=REGBILL&P3PROG=STU_PREBILL' },
    ],
  },
  'stu_mbsvch.php': {
    title: 'Bookstore textbook information',
    subtitle: 'Textbook voucher and BBA/OBU bookstore details for your classes.',
    category: 'Financial',
    printable: true,
    related: [{ label: 'Class schedule', href: '/info/p3/STUSCHED.php?P3PROG=STU_STUSCHED' }],
  },
  'finaidoffer.php': {
    title: 'Financial aid offer letter',
    subtitle: 'Itemized scholarships, grants, work study, and loan offers.',
    category: 'Financial',
    printable: true,
    related: [
      { label: 'Pre-bill', href: '/info/p3/REGBILL.php?type=REGBILL&P3PROG=STU_PREBILL' },
      { label: 'Accept or decline loans', href: '/info/p3/AWARDLETTER.php?P3PROG=AWARDLETTER' },
    ],
  },
  'ws_stuhours.php': {
    title: 'Work study hours',
    subtitle: 'Track and enter your campus work study timesheet hours.',
    category: 'Financial',
    isLiveForm: true,
    related: [{ label: 'Work study packet', href: '/info/p3/WORKSTUDYPACKET.php?P3PROG=WORKSTUDYPACKET' }],
  },
  'workstudypacket.php': {
    title: 'Work study student packet',
    subtitle: 'Required campus employment documents and onboarding forms.',
    category: 'Work study',
    isLiveForm: true,
    related: [{ label: 'Work study hours', href: '/info/p3/WS_STUHOURS.php?P3PROG=WS_STUHOURS' }],
  },

  // Housing & Student Development
  'hsintent1.php': {
    title: 'Housing: Fall application',
    subtitle: 'Submit your residence hall preferences for the Fall semester.',
    category: 'Student development',
    isLiveForm: true,
    related: [
      { label: 'Housing contract', href: '/info/p3/HOUSCONTRACTS.php?P3PROG=HOUSCONTRACTS' },
      { label: 'Housing and chapel', href: '/info/p3/STUSERVINFO.php?P3PROG=STUSERVINFO' },
    ],
  },
  'houscontracts.php': {
    title: 'Housing contract',
    subtitle: 'Review or sign your campus housing contract.',
    category: 'Student development',
    isLiveForm: true,
    printable: true,
    related: [{ label: 'Housing and chapel', href: '/info/p3/STUSERVINFO.php?P3PROG=STUSERVINFO' }],
  },
  'hsintent.php': {
    title: 'Housing: Spring intentions',
    subtitle: 'Confirm your Spring semester residence hall plans.',
    category: 'Student development',
    isLiveForm: true,
    related: [{ label: 'Housing and chapel', href: '/info/p3/STUSERVINFO.php?P3PROG=STUSERVINFO' }],
  },
  'loftrental.php': {
    title: 'Loft rental agreement',
    subtitle: 'Review or request a residence hall bed loft rental.',
    category: 'Student development',
    isLiveForm: true,
    related: [{ label: 'Housing and chapel', href: '/info/p3/STUSERVINFO.php?P3PROG=STUSERVINFO' }],
  },
  'hous2checkin.php': {
    title: 'Housing check-in and check-out',
    subtitle: 'Room condition inspection and semester check-in console.',
    category: 'Housing',
    isLiveForm: true,
    related: [{ label: 'Housing and chapel', href: '/info/p3/STUSERVINFO.php?P3PROG=STUSERVINFO' }],
  },

  // Applicant, Arts Series, Registrar, RSVP, Senate, Study Abroad, Surveys
  'applinfo.php': {
    title: 'Application information',
    subtitle: 'Admissions application details on file with OBU.',
    category: 'Applicant',
    related: [{ label: 'My profile', href: '/info/p3/STUPROFILE.php?P3PROG=STU_STUPROFILE' }],
  },
  'swipesurv.php': {
    title: 'Arts series surveys',
    subtitle: 'Entrance survey and Arts Engagement event responses.',
    category: 'Arts series',
    isLiveForm: true,
    related: [{ label: 'General academic', href: '/info/p3/GENACADEMIC.php?P3PROG=GENACADEMIC' }],
  },
  'grdchkapt.php': {
    title: 'Grad check appointment',
    subtitle: 'Schedule your degree audit appointment with the Registrar.',
    category: 'Registrar',
    isLiveForm: true,
    related: [{ label: 'Degree plan', href: '/info/p3/DPLIST.php?P3PROG=STU_DPLIST' }],
  },
  'rsvpsys.php': {
    title: 'OBU room reservations',
    subtitle: 'Reserve campus rooms and check existing bookings.',
    category: 'RSVP system',
    isLiveForm: true,
    related: [{ label: 'Reserve Walker', href: '/info/p3/Walker.php?P3PROG=WALKER' }],
  },
  'walker.php': {
    title: 'Reserve Walker Conference Center',
    subtitle: 'Public access room reservation schedule for Walker.',
    category: 'RSVP system',
    isLiveForm: true,
    related: [{ label: 'OBU room reservations', href: '/info/P3/RSVPsys.php?P3PROG=RSVPSYS' }],
  },
  'endowthankstu.php': {
    title: 'Scholarship thank you notes',
    subtitle: 'Write and submit thank you notes for endowed scholarships.',
    category: 'Scholarship thanks',
    isLiveForm: true,
    related: [{ label: 'Financial aid offer', href: '/info/p3/FinAidOffer.php?inclhead=N&P3PROG=FINAIDOFFER' }],
  },
  'sestuvote.php': {
    title: 'Student elections',
    subtitle: 'Vote in active Ouachita Student Senate elections.',
    category: 'Student senate',
    isLiveForm: true,
    related: [{ label: 'Student Senate soundboard', href: '/info/p3/SOUNDBOARD.php?P3PROG=SOUNDBOARD' }],
  },
  'soundboard.php': {
    title: 'Student Senate soundboard',
    subtitle: 'Send feedback or proposals to Student Senate.',
    category: 'Student senate',
    isLiveForm: true,
    related: [{ label: 'Student elections', href: '/info/p3/SESTUVOTE.php?P3PROG=STU_SESTUVOTE' }],
  },
  'tcamaster.php': {
    title: 'Traffic court appeal',
    subtitle: 'Appeal a campus parking citation through Student Senate traffic court.',
    category: 'Student senate',
    isLiveForm: true,
    related: [{ label: 'Dashboard', href: '/info/p3/LANDINGPAGE.php?P3PROG=LANDINGPAGE' }],
  },
  'saclssub.php': {
    title: 'Study abroad course substitutions',
    subtitle: 'Approved course equivalencies and substitution guidance for study abroad.',
    category: 'Study abroad',
    related: [
      { label: 'Study abroad application', href: '/info/p3/SAAPPL.php?P3PROG=STU_SAAPPL' },
      { label: 'SubSheet', href: '/info/p3/SUBSHEET.php?P3PROG=SUBSHEET' },
    ],
  },
  'polls.php': {
    title: 'OBU surveys',
    subtitle: 'Active campus surveys and feedback forms.',
    category: 'Surveys',
    isLiveForm: true,
    related: [{ label: 'Dashboard', href: '/info/p3/LANDINGPAGE.php?P3PROG=LANDINGPAGE' }],
  },
  'contact.php': {
    title: 'Contact campus office',
    subtitle: 'Send a message to an Ouachita campus office.',
    category: 'My campus',
    isLiveForm: true,
    related: [{ label: 'Dashboard', href: '/info/p3/LANDINGPAGE.php?P3PROG=LANDINGPAGE' }],
  },
};

export function lookupPortalRoute(pathname: string, search = ''): PortalRouteMeta | null {
  const file = (pathname.split('/').pop() || '').toLowerCase();
  const base = ROUTES[file];
  if (!base) return null;

  if (file === 'swipesurv.php') {
    const params = new URLSearchParams(search);
    if (params.get('SVTYPE')?.toLowerCase() === 'in') {
      return {
        ...base,
        title: 'Arts series: entrance survey',
        subtitle: 'Complete your Arts Engagement entrance survey.',
      };
    }
    return {
      ...base,
      title: 'Arts series: survey responses',
      subtitle: 'Your submitted Arts Engagement event responses.',
      isLiveForm: false,
    };
  }

  return base;
}

export const ALL_REGISTERED_ROUTES = Object.keys(ROUTES);

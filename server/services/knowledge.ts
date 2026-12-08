/**
 * Transparent, hand-curated knowledge base used by the matching, parsing and
 * skill-gap engines. Everything here is a predefined mapping (not industry
 * data) so every recommendation can be traced back to a rule.
 */

export interface CategoryDef {
  slug: string;
  name: string;
  related: string[];
  keywords: string[];
}

export const CATEGORIES: CategoryDef[] = [
  {
    slug: 'programming-dsa',
    name: 'Programming & DSA',
    related: ['placements', 'projects'],
    keywords: [
      'dsa',
      'data structures',
      'algorithms',
      'leetcode',
      'coding',
      'competitive programming',
      'codechef',
      'codeforces',
    ],
  },
  {
    slug: 'web-development',
    name: 'Web Development',
    related: ['projects', 'hackathons'],
    keywords: ['web', 'website', 'frontend', 'front-end', 'backend', 'back-end', 'full stack', 'full-stack', 'mern'],
  },
  {
    slug: 'ai-ml',
    name: 'AI & Machine Learning',
    related: ['data-science', 'projects'],
    keywords: [
      'machine learning',
      'deep learning',
      'artificial intelligence',
      'ml',
      'ai',
      'neural network',
      'llm',
      'genai',
    ],
  },
  {
    slug: 'data-science',
    name: 'Data Science & Analytics',
    related: ['ai-ml'],
    keywords: ['data science', 'data analyst', 'data analysis', 'analytics', 'dashboard', 'visualization'],
  },
  {
    slug: 'internships',
    name: 'Internships',
    related: ['placements', 'resume-linkedin', 'career-planning'],
    keywords: ['internship', 'intern', 'internships'],
  },
  {
    slug: 'placements',
    name: 'Placements',
    related: ['internships', 'resume-linkedin', 'programming-dsa'],
    keywords: ['placement', 'placements', 'job', 'interview', 'interviews', 'aptitude', 'campus drive', 'package'],
  },
  {
    slug: 'resume-linkedin',
    name: 'Resume & LinkedIn',
    related: ['internships', 'placements'],
    keywords: ['resume', 'cv', 'linkedin', 'portfolio'],
  },
  {
    slug: 'hackathons',
    name: 'Hackathons',
    related: ['projects', 'web-development'],
    keywords: ['hackathon', 'hackathons', 'sih', 'smart india', 'devfolio'],
  },
  {
    slug: 'projects',
    name: 'Projects',
    related: ['hackathons', 'web-development', 'ai-ml'],
    keywords: ['project', 'projects', 'mini project', 'final year project', 'capstone'],
  },
  {
    slug: 'academics',
    name: 'Academic Subjects',
    related: ['general'],
    keywords: [
      'exam',
      'exams',
      'subject',
      'semester',
      'backlog',
      'marks',
      'cgpa',
      'syllabus',
      'notes',
      'maths',
      'mathematics',
    ],
  },
  {
    slug: 'higher-studies',
    name: 'Higher Studies',
    related: ['career-planning'],
    keywords: [
      'gate',
      'gre',
      'ielts',
      'toefl',
      'masters',
      'ms abroad',
      'mtech',
      'm.tech',
      'mba',
      'higher studies',
      'cat exam',
    ],
  },
  {
    slug: 'career-planning',
    name: 'Career Planning',
    related: ['internships', 'higher-studies', 'placements'],
    keywords: ['career', 'roadmap', 'future', 'which field', 'confused', 'guidance'],
  },
  {
    slug: 'general',
    name: 'General College Guidance',
    related: ['academics'],
    keywords: ['college life', 'clubs', 'hostel', 'first year', 'fresher', 'time management'],
  },
];

export const CATEGORY_SLUGS = CATEGORIES.map((c) => c.slug);

/** canonical skill -> aliases that may appear in free text */
export const SKILL_ALIASES: Record<string, string[]> = {
  python: ['python', 'py'],
  java: ['java'],
  'c++': ['c++', 'cpp'],
  javascript: ['javascript', 'js', 'es6'],
  typescript: ['typescript', 'ts'],
  html: ['html', 'html5'],
  css: ['css', 'css3', 'tailwind'],
  react: ['react', 'reactjs', 'react.js', 'next.js', 'nextjs'],
  'node.js': ['node', 'nodejs', 'node.js', 'express'],
  'rest api': ['rest api', 'rest apis', 'api', 'apis'],
  sql: ['sql', 'mysql', 'postgresql', 'postgres', 'dbms', 'database', 'databases'],
  mongodb: ['mongodb', 'mongo', 'nosql'],
  dsa: ['dsa', 'data structures', 'algorithms', 'leetcode'],
  'competitive programming': ['competitive programming', 'cp', 'codeforces', 'codechef'],
  'system design': ['system design', 'lld', 'hld'],
  'machine learning': ['machine learning', 'ml'],
  'deep learning': ['deep learning', 'dl', 'neural networks', 'neural network'],
  tensorflow: ['tensorflow', 'keras'],
  pytorch: ['pytorch', 'torch'],
  nlp: ['nlp', 'natural language processing', 'llm', 'llms'],
  'computer vision': ['computer vision', 'opencv', 'image processing'],
  pandas: ['pandas'],
  numpy: ['numpy'],
  statistics: ['statistics', 'stats', 'probability'],
  'data visualization': [
    'data visualization',
    'data visualisation',
    'visualization',
    'power bi',
    'tableau',
    'matplotlib',
  ],
  excel: ['excel', 'spreadsheets'],
  git: ['git', 'github', 'version control'],
  docker: ['docker', 'containers'],
  aws: ['aws', 'cloud', 'azure', 'gcp'],
  linux: ['linux', 'bash', 'shell'],
  kubernetes: ['kubernetes', 'k8s'],
  android: ['android', 'android development'],
  kotlin: ['kotlin'],
  flutter: ['flutter', 'dart'],
  'ui/ux': ['ui/ux', 'ui ux', 'figma', 'ux', 'design'],
  cybersecurity: ['cybersecurity', 'cyber security', 'security', 'ethical hacking', 'ctf'],
  'computer networks': ['computer networks', 'networking', 'cn'],
  django: ['django'],
  flask: ['flask', 'fastapi'],
  iot: ['iot', 'arduino', 'raspberry pi', 'embedded'],
  matlab: ['matlab'],
  autocad: ['autocad', 'cad', 'solidworks'],
};

/** Skills in the same cluster count as "related" (partial credit) */
export const SKILL_CLUSTERS: Record<string, string[]> = {
  ai: ['machine learning', 'deep learning', 'tensorflow', 'pytorch', 'nlp', 'computer vision'],
  data: ['pandas', 'numpy', 'statistics', 'data visualization', 'excel', 'sql', 'python'],
  frontend: ['html', 'css', 'javascript', 'typescript', 'react', 'ui/ux'],
  backend: ['node.js', 'rest api', 'sql', 'mongodb', 'django', 'flask', 'javascript', 'typescript'],
  programming: ['c++', 'java', 'python', 'dsa', 'competitive programming', 'system design'],
  devops: ['git', 'docker', 'aws', 'linux', 'kubernetes'],
  mobile: ['android', 'kotlin', 'flutter', 'java'],
  security: ['cybersecurity', 'linux', 'computer networks'],
  hardware: ['iot', 'matlab', 'c++', 'autocad'],
};

/** Skill clusters imply which guidance categories a request belongs to */
export const CLUSTER_CATEGORY: Record<string, string> = {
  ai: 'ai-ml',
  data: 'data-science',
  frontend: 'web-development',
  backend: 'web-development',
  programming: 'programming-dsa',
  mobile: 'projects',
};

export const BRANCHES = ['CSE', 'IT', 'AI&DS', 'E&TC', 'Mechanical', 'Civil', 'Electrical'] as const;
export type Branch = (typeof BRANCHES)[number];

export const BRANCH_GROUPS: Branch[][] = [
  ['CSE', 'IT', 'AI&DS'],
  ['E&TC', 'Electrical'],
  ['Mechanical', 'Civil'],
];

export const BRANCH_ALIASES: Record<Branch, string[]> = {
  CSE: ['computer science', 'computer engineering', 'cse', 'comp', 'cs'],
  IT: ['information technology'],
  'AI&DS': ['ai&ds', 'ai & ds', 'aids', 'ai and ds', 'artificial intelligence and data science'],
  'E&TC': ['e&tc', 'entc', 'electronics', 'electronics and telecommunication', 'ece'],
  Mechanical: ['mechanical', 'mech'],
  Civil: ['civil'],
  Electrical: ['electrical', 'eee'],
};

export const COMM_METHODS = ['in-person', 'video-call', 'chat'] as const;
export type CommMethod = (typeof COMM_METHODS)[number];

export interface GoalPath {
  id: string;
  label: string;
  keywords: string[];
  /** each requirement is satisfied by ANY of the listed skills */
  requirements: { anyOf: string[]; why: string }[];
  milestones: string[];
  category: string;
}

export const GOAL_PATHS: GoalPath[] = [
  {
    id: 'data-analyst',
    label: 'Data Analyst Internship',
    category: 'data-science',
    keywords: ['data analyst', 'data analytics', 'business analyst', 'analytics'],
    requirements: [
      { anyOf: ['sql'], why: 'Querying and joining data is the core daily task' },
      { anyOf: ['excel'], why: 'Most teams still share analyses in spreadsheets' },
      { anyOf: ['python'], why: 'Automating cleaning and analysis' },
      { anyOf: ['pandas'], why: 'Data cleaning and transformation in Python' },
      { anyOf: ['statistics'], why: 'Interpreting trends, distributions and A/B results' },
      { anyOf: ['data visualization'], why: 'Communicating findings via dashboards' },
    ],
    milestones: [
      'Build 2 dashboard projects on public datasets',
      'Write one end-to-end case study',
      'Practise SQL interview questions',
    ],
  },
  {
    id: 'data-scientist',
    label: 'Data Scientist',
    category: 'data-science',
    keywords: ['data scientist', 'data science'],
    requirements: [
      { anyOf: ['python'], why: 'Primary language of the field' },
      { anyOf: ['pandas', 'numpy'], why: 'Working with tabular and numeric data' },
      { anyOf: ['statistics'], why: 'Foundation for modelling and inference' },
      { anyOf: ['machine learning'], why: 'Building predictive models' },
      { anyOf: ['sql'], why: 'Extracting data from real systems' },
      { anyOf: ['data visualization'], why: 'Exploratory analysis and storytelling' },
    ],
    milestones: ['Complete 2 Kaggle-style projects', 'Publish notebooks on GitHub', 'Explain one model end-to-end'],
  },
  {
    id: 'ml-engineer',
    label: 'Machine Learning Engineer',
    category: 'ai-ml',
    keywords: ['machine learning', 'ml engineer', 'ai engineer', 'deep learning', 'ml', 'ai'],
    requirements: [
      { anyOf: ['python'], why: 'Primary ML language' },
      { anyOf: ['numpy', 'pandas'], why: 'Data handling for model pipelines' },
      { anyOf: ['statistics'], why: 'Understanding model behaviour and evaluation' },
      { anyOf: ['machine learning'], why: 'Classical algorithms and evaluation' },
      { anyOf: ['deep learning'], why: 'Neural networks for vision / language tasks' },
      { anyOf: ['pytorch', 'tensorflow'], why: 'Industry-standard training frameworks' },
      { anyOf: ['git'], why: 'Collaborating on and versioning experiments' },
    ],
    milestones: [
      'Train and deploy one model as an API',
      'Participate in one ML hackathon',
      'Reproduce a simple research paper',
    ],
  },
  {
    id: 'frontend',
    label: 'Frontend Developer',
    category: 'web-development',
    keywords: ['frontend', 'front-end', 'front end', 'ui developer', 'react developer'],
    requirements: [
      { anyOf: ['html'], why: 'Structure of every web page' },
      { anyOf: ['css'], why: 'Layout and responsive design' },
      { anyOf: ['javascript'], why: 'Interactivity and logic in the browser' },
      { anyOf: ['react'], why: 'Most demanded UI library' },
      { anyOf: ['typescript'], why: 'Type safety expected in professional codebases' },
      { anyOf: ['git'], why: 'Team collaboration' },
    ],
    milestones: ['Ship 3 responsive projects', 'Deploy a portfolio site', 'Contribute one open-source PR'],
  },
  {
    id: 'backend',
    label: 'Backend Developer',
    category: 'web-development',
    keywords: ['backend', 'back-end', 'back end', 'server side', 'api developer'],
    requirements: [
      { anyOf: ['node.js', 'django', 'flask', 'java'], why: 'A server-side framework' },
      { anyOf: ['rest api'], why: 'Designing APIs that clients consume' },
      { anyOf: ['sql'], why: 'Relational data modelling' },
      { anyOf: ['mongodb'], why: 'Document databases appear in many stacks' },
      { anyOf: ['git'], why: 'Team collaboration' },
      { anyOf: ['docker'], why: 'Packaging and deploying services' },
    ],
    milestones: ['Build an authenticated REST API', 'Deploy it publicly', 'Write tests for it'],
  },
  {
    id: 'full-stack',
    label: 'Full Stack Developer',
    category: 'web-development',
    keywords: ['full stack', 'full-stack', 'fullstack', 'mern', 'web developer', 'web development'],
    requirements: [
      { anyOf: ['html', 'css'], why: 'Web fundamentals' },
      { anyOf: ['javascript', 'typescript'], why: 'Language of the web' },
      { anyOf: ['react'], why: 'Frontend framework' },
      { anyOf: ['node.js', 'django', 'flask'], why: 'Backend framework' },
      { anyOf: ['sql', 'mongodb'], why: 'Persisting data' },
      { anyOf: ['git'], why: 'Collaboration and deployment workflows' },
    ],
    milestones: ['Build and deploy one full-stack app with auth', 'Join a hackathon team as a full-stack dev'],
  },
  {
    id: 'sde',
    label: 'Software Engineer (Placements)',
    category: 'placements',
    keywords: [
      'sde',
      'software engineer',
      'software developer',
      'placement',
      'placements',
      'product company',
      'faang',
      'job',
    ],
    requirements: [
      { anyOf: ['dsa'], why: 'Core of most coding interviews' },
      { anyOf: ['c++', 'java', 'python'], why: 'One strong interview language' },
      { anyOf: ['sql'], why: 'DBMS questions are common in interviews' },
      { anyOf: ['computer networks'], why: 'Core CS fundamentals rounds' },
      { anyOf: ['system design'], why: 'Asked for higher packages and SDE-2 tracks' },
      { anyOf: ['git'], why: 'Expected for any engineering role' },
    ],
    milestones: ['Solve 250+ DSA problems across topics', 'Two resume-worthy projects', 'Mock interviews with seniors'],
  },
  {
    id: 'android',
    label: 'Android Developer',
    category: 'projects',
    keywords: ['android', 'mobile app', 'app developer', 'flutter'],
    requirements: [
      { anyOf: ['kotlin', 'java', 'flutter'], why: 'App development language' },
      { anyOf: ['android', 'flutter'], why: 'Platform SDK knowledge' },
      { anyOf: ['rest api'], why: 'Connecting apps to backends' },
      { anyOf: ['git'], why: 'Collaboration' },
      { anyOf: ['ui/ux'], why: 'Building usable mobile interfaces' },
    ],
    milestones: ['Publish one app (Play Store or APK)', 'Integrate a real API'],
  },
  {
    id: 'cloud-devops',
    label: 'Cloud / DevOps Engineer',
    category: 'career-planning',
    keywords: ['devops', 'cloud', 'sre', 'aws'],
    requirements: [
      { anyOf: ['linux'], why: 'Servers run on Linux' },
      { anyOf: ['git'], why: 'Everything is version-controlled' },
      { anyOf: ['docker'], why: 'Containers are the deployment unit' },
      { anyOf: ['aws'], why: 'Cloud platform skills' },
      { anyOf: ['kubernetes'], why: 'Orchestrating containers at scale' },
      { anyOf: ['python'], why: 'Scripting and automation' },
    ],
    milestones: ['Deploy a containerised app with CI/CD', 'Earn one cloud fundamentals certification'],
  },
  {
    id: 'cybersecurity',
    label: 'Cybersecurity Analyst',
    category: 'career-planning',
    keywords: ['cybersecurity', 'cyber security', 'ethical hacking', 'security analyst', 'pentest'],
    requirements: [
      { anyOf: ['linux'], why: 'Most security tooling is Linux-based' },
      { anyOf: ['computer networks'], why: 'Understanding attacks needs networking' },
      { anyOf: ['python'], why: 'Writing scripts and tools' },
      { anyOf: ['cybersecurity'], why: 'Security concepts and practice' },
    ],
    milestones: ['Play 3 CTF competitions', 'Document one home-lab project'],
  },
  {
    id: 'hackathon',
    label: 'First Hackathon',
    category: 'hackathons',
    keywords: ['hackathon', 'hackathons', 'first hackathon'],
    requirements: [
      { anyOf: ['git'], why: 'Collaborating fast as a team' },
      { anyOf: ['javascript', 'python'], why: 'A language for rapid prototyping' },
      { anyOf: ['react', 'flutter', 'django', 'flask', 'node.js'], why: 'A framework to ship a demo quickly' },
      { anyOf: ['ui/ux'], why: 'Presentable demos win judges' },
    ],
    milestones: ['Build a small project in 24 hours as practice', 'Join a team via the Opportunities hub'],
  },
];

export const CAMPUS_TIMEZONE = 'Asia/Kolkata';
export const CAMPUS_UTC_OFFSET = '+05:30';

/** Portfolio project templates used by the Goal-to-Achievement Navigator */
export const PROJECT_IDEAS: { title: string; skills: string[]; outcome: string }[] = [
  {
    title: 'Placement statistics dashboard',
    skills: ['sql', 'excel', 'data visualization'],
    outcome: 'Shows you can turn raw data into decisions',
  },
  {
    title: 'Exploratory analysis of a public dataset with pandas',
    skills: ['python', 'pandas', 'statistics', 'data visualization'],
    outcome: 'A notebook recruiters can read end to end',
  },
  {
    title: 'Predict student course success (classification)',
    skills: ['python', 'machine learning', 'pandas', 'numpy'],
    outcome: 'An end-to-end ML pipeline with evaluation',
  },
  {
    title: 'Image classifier deployed as an API',
    skills: ['deep learning', 'pytorch', 'tensorflow', 'computer vision', 'docker'],
    outcome: 'Demonstrates model training and deployment',
  },
  {
    title: 'Campus Q&A chatbot over college notices',
    skills: ['nlp', 'python', 'rest api'],
    outcome: 'Practical NLP on local data',
  },
  {
    title: 'Responsive portfolio + project showcase site',
    skills: ['html', 'css', 'javascript', 'react', 'typescript'],
    outcome: 'A live link for every application',
  },
  {
    title: 'Authenticated REST API for a club management app',
    skills: ['node.js', 'rest api', 'sql', 'mongodb', 'git'],
    outcome: 'Backend design, auth and persistence',
  },
  {
    title: 'Full-stack lost-and-found app for campus',
    skills: ['react', 'node.js', 'sql', 'git'],
    outcome: 'Ship a complete product used by real students',
  },
  {
    title: '100-problem DSA tracker with patterns',
    skills: ['dsa', 'c++', 'java', 'python'],
    outcome: 'Structured interview preparation',
  },
  {
    title: 'Containerised app with CI/CD to the cloud',
    skills: ['docker', 'aws', 'linux', 'git', 'kubernetes'],
    outcome: 'Real DevOps workflow experience',
  },
  {
    title: 'Android attendance tracker',
    skills: ['android', 'kotlin', 'flutter', 'rest api'],
    outcome: 'A published mobile app',
  },
  {
    title: 'Home-lab network security audit write-up',
    skills: ['linux', 'computer networks', 'cybersecurity'],
    outcome: 'Hands-on security evidence',
  },
  { title: 'Figma redesign of a campus portal', skills: ['ui/ux'], outcome: 'Design thinking portfolio piece' },
];

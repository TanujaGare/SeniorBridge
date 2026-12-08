import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import type { DB } from './db.ts';
import { CATEGORIES } from './services/knowledge.ts';
import { creditsFor } from './services/rewards.ts';
import { addDays, campusDate } from './services/time.ts';
import { categoryId, setMentorCategories, setUserSkills, tagEntitySkills } from './repo.ts';
import { DEMO_ACCOUNTS } from './routes/auth.ts';

/**
 * SAMPLE DATA ONLY. All people, projects and achievements below are fictional
 * demo records (flagged is_demo = 1) used so judges can try the platform.
 */
type Exp = [type: string, title: string, description: string, verified?: boolean];
interface SeedSenior {
  email: string;
  name: string;
  branch: string;
  year: number;
  bio: string;
  headline: string;
  skills: string[];
  categories: string[];
  experiences: Exp[];
  comm: string[];
  slots: [number, string, number][];
  available?: boolean;
  inactiveDays?: number;
  verified?: boolean;
}

const SENIORS: SeedSenior[] = [
  {
    email: DEMO_ACCOUNTS.senior,
    name: 'Aditya Patil',
    branch: 'CSE',
    year: 4,
    verified: true,
    bio: 'Final-year CSE. I enjoy helping juniors get started with ML, hackathons and their first internship.',
    headline: 'ML projects · SIH finalist · Data science intern',
    skills: ['python', 'machine learning', 'deep learning', 'pytorch', 'pandas', 'sql', 'git', 'statistics'],
    categories: ['ai-ml', 'data-science', 'hackathons', 'internships', 'projects'],
    experiences: [
      [
        'project',
        'Crop disease detection with CNNs',
        'Deep learning model (PyTorch) classifying leaf images; 92% accuracy.',
        true,
      ],
      ['project', 'Placement analytics dashboard', 'Python + pandas + SQL dashboard analysing placement trends.', true],
      [
        'internship',
        'Data Science Intern, Pune analytics startup',
        'Built churn prediction with machine learning and SQL pipelines.',
        true,
      ],
      ['hackathon', 'Smart India Hackathon finalist', 'Team lead for an AI-based crop advisory app.'],
      ['certification', 'Deep Learning Specialization', 'Online course certificate.'],
    ],
    comm: ['in-person', 'video-call', 'chat'],
    slots: [
      [1, '18:00', 60],
      [3, '18:00', 60],
      [6, '11:00', 60],
      [4, '19:00', 30],
    ],
  },
  {
    email: 'sneha.kulkarni@seniorbridge.demo',
    name: 'Sneha Kulkarni',
    branch: 'IT',
    year: 4,
    verified: true,
    bio: 'Frontend developer. Interned at a SaaS company. Love reviewing resumes and portfolios.',
    headline: 'React developer · Resume reviews',
    skills: ['javascript', 'typescript', 'react', 'html', 'css', 'node.js', 'git', 'ui/ux'],
    categories: ['web-development', 'resume-linkedin', 'internships', 'projects'],
    experiences: [
      ['internship', 'Frontend Intern, SaaS product company', 'Built React and TypeScript dashboards.', true],
      ['project', 'Campus events web app', 'React + Node.js web app used by 3 college clubs.', true],
      ['hackathon', 'HackTheMountains participant', 'Built a web accessibility checker.'],
    ],
    comm: ['video-call', 'chat'],
    slots: [
      [2, '19:00', 45],
      [5, '19:00', 45],
      [0, '17:00', 60],
    ],
  },
  {
    email: 'rohan.deshmukh@seniorbridge.demo',
    name: 'Rohan Deshmukh',
    branch: 'CSE',
    year: 4,
    verified: true,
    bio: 'Competitive programmer, placed via campus drive. Happy to help with DSA and interview prep.',
    headline: 'DSA · Placements · Codeforces Expert',
    skills: ['c++', 'dsa', 'competitive programming', 'java', 'sql', 'system design', 'computer networks'],
    categories: ['programming-dsa', 'placements', 'career-planning'],
    experiences: [
      ['achievement', 'Codeforces Expert', 'Rated 1650+ on Codeforces.', true],
      [
        'internship',
        'SDE Intern, product-based company',
        'Backend services in Java; converted to full-time offer.',
        true,
      ],
      ['project', 'DSA visualiser', 'Interactive visualiser for algorithms and data structures in C++/web.'],
    ],
    comm: ['in-person', 'video-call'],
    slots: [
      [1, '20:00', 60],
      [4, '20:00', 60],
      [6, '16:00', 60],
    ],
  },
  {
    email: 'priya.joshi@seniorbridge.demo',
    name: 'Priya Joshi',
    branch: 'AI&DS',
    year: 3,
    bio: 'Data analytics enthusiast. Power BI and SQL dashboards are my thing.',
    headline: 'Data analytics · SQL · Power BI',
    skills: ['sql', 'excel', 'data visualization', 'python', 'pandas', 'statistics'],
    categories: ['data-science', 'internships', 'academics'],
    experiences: [
      ['internship', 'Data Analyst Intern, retail company', 'SQL reporting and Power BI dashboards.'],
      ['project', 'Sales data visualization dashboard', 'Power BI + SQL analytics on a public retail dataset.'],
    ],
    comm: ['chat', 'video-call'],
    slots: [
      [2, '18:00', 30],
      [5, '18:00', 30],
    ],
  },
  {
    email: 'karan.mehta@seniorbridge.demo',
    name: 'Karan Mehta',
    branch: 'CSE',
    year: 3,
    bio: 'Backend and cloud. Maintainer of a small open-source CLI tool.',
    headline: 'Backend · Docker · Open source',
    skills: ['node.js', 'rest api', 'mongodb', 'sql', 'docker', 'aws', 'linux', 'git'],
    categories: ['web-development', 'projects', 'hackathons'],
    experiences: [
      ['project', 'Open-source deployment CLI', 'Node.js CLI that deploys Docker containers to AWS.', true],
      ['hackathon', 'Devfolio hackathon winner (track prize)', 'Backend for a real-time bus tracking app.'],
      ['hackathon', 'College 24h hackathon runner-up', 'REST API and MongoDB backend.'],
    ],
    comm: ['video-call', 'chat', 'in-person'],
    slots: [
      [3, '20:00', 60],
      [0, '11:00', 60],
    ],
  },
  {
    email: 'ananya.rao@seniorbridge.demo',
    name: 'Ananya Rao',
    branch: 'E&TC',
    year: 4,
    bio: 'E&TC final year, built IoT projects and cracked GATE. Ask me about core vs IT and higher studies.',
    headline: 'IoT · GATE qualified · Higher studies',
    skills: ['iot', 'c++', 'python', 'matlab'],
    categories: ['higher-studies', 'academics', 'projects', 'career-planning'],
    experiences: [
      ['project', 'IoT smart irrigation system', 'Arduino and sensor-based irrigation controller.', true],
      ['achievement', 'GATE ECE qualified', 'Qualified GATE in final year.'],
    ],
    comm: ['in-person', 'video-call'],
    slots: [[6, '10:00', 60]],
  },
  {
    email: 'vikram.shinde@seniorbridge.demo',
    name: 'Vikram Shinde',
    branch: 'Mechanical',
    year: 4,
    bio: 'Mechanical final year. CAD design and SAE BAJA team member.',
    headline: 'CAD · SAE BAJA · Core placements',
    skills: ['autocad', 'matlab'],
    categories: ['projects', 'placements', 'general'],
    experiences: [
      ['hackathon', 'SAE BAJA team member', 'Chassis design team for the college ATV.'],
      ['internship', 'Design Intern, automotive supplier', 'CAD modelling of components.'],
    ],
    comm: ['in-person'],
    slots: [[2, '17:00', 60]],
  },
  {
    email: 'meera.iyer@seniorbridge.demo',
    name: 'Meera Iyer',
    branch: 'CSE',
    year: 3,
    available: false,
    bio: 'NLP and LLM projects. Currently busy with exams, back soon!',
    headline: 'NLP · LLM apps',
    skills: ['python', 'nlp', 'machine learning', 'deep learning', 'tensorflow'],
    categories: ['ai-ml', 'projects'],
    experiences: [['project', 'Marathi news summariser', 'NLP model fine-tuned for summarisation.']],
    comm: ['video-call'],
    slots: [],
  },
  {
    email: 'arjun.pawar@seniorbridge.demo',
    name: 'Arjun Pawar',
    branch: 'IT',
    year: 4,
    inactiveDays: 45,
    bio: 'Android developer, built apps for college fests.',
    headline: 'Android · Kotlin',
    skills: ['android', 'kotlin', 'java', 'git', 'rest api'],
    categories: ['projects', 'hackathons'],
    experiences: [['project', 'College fest Android app', 'Kotlin app with 2k+ downloads during the fest.']],
    comm: ['chat'],
    slots: [[5, '20:00', 30]],
  },
  {
    email: 'isha.gokhale@seniorbridge.demo',
    name: 'Isha Gokhale',
    branch: 'AI&DS',
    year: 4,
    verified: true,
    bio: 'Computer vision research intern; preparing for MS abroad.',
    headline: 'Computer vision · Research · MS applications',
    skills: ['python', 'computer vision', 'deep learning', 'pytorch', 'machine learning', 'numpy'],
    categories: ['ai-ml', 'higher-studies', 'career-planning'],
    experiences: [
      [
        'internship',
        'Research Intern, IIT summer programme',
        'Computer vision for medical images using PyTorch.',
        true,
      ],
      ['achievement', 'Paper accepted at a student workshop', 'Deep learning for X-ray classification.'],
    ],
    comm: ['video-call'],
    slots: [
      [0, '18:00', 60],
      [3, '17:00', 45],
    ],
  },
];

// Graduated alumna: no longer mentoring, but her knowledge stays in Campus Memory
SENIORS.push({
  email: 'neha.kapoor@seniorbridge.demo',
  name: 'Neha Kapoor',
  branch: 'CSE',
  year: 5,
  available: false,
  verified: true,
  bio: 'Batch of 2025 alumna, now a data analyst at a fintech company. Sharing what I learned for future batches.',
  headline: 'Alumni 2025 · Data Analyst at a fintech',
  skills: ['sql', 'excel', 'python', 'pandas', 'statistics', 'data visualization'],
  categories: ['data-science', 'placements'],
  experiences: [
    [
      'internship',
      'Data Analyst Intern, fintech company',
      'SQL, Excel and Power BI reporting on transaction data.',
      true,
    ],
  ],
  comm: ['chat'],
  slots: [],
});

const JUNIORS = [
  {
    email: DEMO_ACCOUNTS.junior,
    name: 'Riya Sharma',
    branch: 'CSE',
    year: 2,
    goal: 'Machine learning internship',
    skills: ['python', 'html', 'git'],
    interests: ['machine learning', 'hackathons'],
    bio: 'Second-year CSE student. Know basic Python, want to learn ML and join my first hackathon.',
  },
  {
    email: 'omkar.jadhav@seniorbridge.demo',
    name: 'Omkar Jadhav',
    branch: 'IT',
    year: 1,
    goal: 'Frontend developer',
    skills: ['html', 'css'],
    interests: ['react', 'ui/ux'],
    bio: 'First year, curious about web development.',
  },
  {
    email: 'tanvi.more@seniorbridge.demo',
    name: 'Tanvi More',
    branch: 'AI&DS',
    year: 2,
    goal: 'Data analyst internship',
    skills: ['python', 'sql'],
    interests: ['data visualization'],
    bio: 'Interested in analytics.',
  },
  {
    email: 'sahil.kale@seniorbridge.demo',
    name: 'Sahil Kale',
    branch: 'E&TC',
    year: 2,
    goal: 'Software engineer placement',
    skills: ['c++'],
    interests: ['dsa'],
    bio: 'E&TC student exploring software roles.',
  },
];

const iso = (d: Date) => d.toISOString();
const daysAgo = (n: number, hour = 12) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  d.setUTCHours(hour, 30, 0, 0);
  return d;
};

export function seedIfEmpty(db: DB) {
  if (db.get('SELECT COUNT(*) AS n FROM categories')!.n === 0) {
    for (const c of CATEGORIES) db.run('INSERT INTO categories (slug, name) VALUES (?, ?)', c.slug, c.name);
  }
  if (db.get('SELECT COUNT(*) AS n FROM users')!.n > 0) return;

  // Random, never-disclosed password: sample accounts are only reachable through demo login
  const hash = bcrypt.hashSync(randomBytes(24).toString('hex'), 8);

  db.tx(() => {
    const ids: Record<string, number> = {};
    const addUser = (
      email: string,
      name: string,
      role: string,
      branch: string | null,
      year: number | null,
      bio = '',
      goal = '',
      interests: string[] = [],
    ) => {
      ids[email] = db.run(
        `INSERT INTO users (email, password_hash, name, role, branch, year, bio, goal, interests, is_demo)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        email,
        hash,
        name,
        role,
        branch,
        year,
        bio,
        goal,
        JSON.stringify(interests),
      ).id;
      return ids[email];
    };

    addUser(DEMO_ACCOUNTS.admin, 'Campus Admin (Demo)', 'admin', null, null, 'Platform administrator demo account.');

    for (const s of SENIORS) {
      const id = addUser(s.email, s.name, 'senior', s.branch, s.year, s.bio);
      db.run(
        'INSERT INTO mentor_profiles (user_id, headline, available, comm_methods, verified, verified_at) VALUES (?, ?, ?, ?, ?, ?)',
        id,
        s.headline,
        s.available === false ? 0 : 1,
        JSON.stringify(s.comm),
        s.verified ? 1 : 0,
        s.verified ? iso(new Date()) : null,
      );
      setUserSkills(db, id, s.skills);
      setMentorCategories(db, id, s.categories);
      for (const [type, title, description, verified] of s.experiences) {
        db.run(
          'INSERT INTO mentor_experiences (user_id, type, title, description, verified) VALUES (?, ?, ?, ?, ?)',
          id,
          type,
          title,
          description,
          verified ? 1 : 0,
        );
      }
      for (const [dow, time, dur] of s.slots) {
        db.run(
          'INSERT INTO availability_slots (mentor_id, day_of_week, start_time, duration_min) VALUES (?, ?, ?, ?)',
          id,
          dow,
          time,
          dur,
        );
      }
      if (s.inactiveDays) db.run('UPDATE users SET last_active_at = ? WHERE id = ?', iso(daysAgo(s.inactiveDays)), id);
    }
    for (const j of JUNIORS) {
      const id = addUser(j.email, j.name, 'junior', j.branch, j.year, j.bio, j.goal, j.interests);
      setUserSkills(db, id, j.skills);
    }

    const cat = (slug: string) => categoryId(db, slug);
    const request = (
      junior: string,
      mentor: string,
      slug: string,
      title: string,
      description: string,
      status: string,
      createdDaysAgo: number,
      skills: string[] = [],
      anonymous = false,
    ) =>
      db.run(
        `INSERT INTO mentorship_requests (junior_id, mentor_id, category_id, title, description, skills, comm_method, status, is_anonymous, match_score, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 'video-call', ?, ?, NULL, ?, ?)`,
        ids[junior],
        ids[mentor],
        cat(slug),
        title,
        description,
        JSON.stringify(skills),
        status,
        anonymous ? 1 : 0,
        iso(daysAgo(createdDaysAgo)),
        iso(daysAgo(Math.max(0, createdDaysAgo - 1))),
      ).id;

    const completed = (
      junior: string,
      mentor: string,
      slug: string,
      title: string,
      whenDaysAgo: number,
      rating?: [number, number, number, number, string],
    ) => {
      const rid = request(
        junior,
        mentor,
        slug,
        title,
        `${title}. (Sample historical session.)`,
        'completed',
        whenDaysAgo + 2,
      );
      const sid = db.run(
        `INSERT INTO sessions (request_id, mentor_id, junior_id, starts_at, duration_min, status, mentor_confirmed, junior_confirmed)
                          VALUES (?, ?, ?, ?, 60, 'completed', 1, 1)`,
        rid,
        ids[mentor],
        ids[junior],
        iso(daysAgo(whenDaysAgo)),
      ).id;
      db.run(
        'INSERT INTO mentor_credits (mentor_id, session_id, amount, reason, created_at) VALUES (?, ?, ?, ?, ?)',
        ids[mentor],
        sid,
        creditsFor(slug),
        `Completed session: ${title}`,
        iso(daysAgo(whenDaysAgo)),
      );
      if (rating) {
        db.run(
          `INSERT INTO feedback (session_id, junior_id, mentor_id, overall, helpfulness, relevance, communication, comment, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          sid,
          ids[junior],
          ids[mentor],
          ...rating,
          iso(daysAgo(whenDaysAgo)),
        );
      }
    };

    const A = DEMO_ACCOUNTS.senior,
      R = DEMO_ACCOUNTS.junior;
    const SN = 'sneha.kulkarni@seniorbridge.demo',
      RD = 'rohan.deshmukh@seniorbridge.demo',
      PJ = 'priya.joshi@seniorbridge.demo';
    const KM = 'karan.mehta@seniorbridge.demo',
      IG = 'isha.gokhale@seniorbridge.demo';
    const OJ = 'omkar.jadhav@seniorbridge.demo',
      TM = 'tanvi.more@seniorbridge.demo',
      SK = 'sahil.kale@seniorbridge.demo';

    // Historical completed sessions (populate dashboards and leaderboards)
    completed(TM, A, 'data-science', 'Pandas basics walkthrough', 20, [
      5,
      5,
      5,
      4,
      'Very clear explanation of pandas groupby.',
    ]);
    completed(SK, A, 'internships', 'Internship search strategy', 12, [4, 4, 5, 4, 'Good pointers on where to apply.']);
    completed(OJ, A, 'hackathons', 'Preparing for first hackathon', 6, [5, 5, 4, 5, 'Helped me form a team!']);
    completed(R, A, 'ai-ml', 'ML learning roadmap', 9, [
      5,
      5,
      5,
      5,
      'Great roadmap, now doing my first Kaggle project.',
    ]);
    completed(OJ, SN, 'resume-linkedin', 'Resume review', 15, [5, 5, 5, 5, 'Detailed resume feedback.']);
    completed(R, SN, 'web-development', 'React fundamentals', 8, [4, 4, 4, 5, '']);
    completed(TM, SN, 'projects', 'Portfolio website project plan', 3, [5, 4, 5, 5, 'Practical advice.']);
    completed(SK, RD, 'programming-dsa', 'DSA roadmap for placements', 18, [
      5,
      5,
      5,
      4,
      'Structured plan for 6 months.',
    ]);
    completed(SK, RD, 'placements', 'Mock interview', 4, [5, 5, 5, 5, 'Mock interview was super useful.']);
    completed(TM, PJ, 'data-science', 'SQL joins doubt session', 7, [4, 5, 4, 4, '']);
    completed(OJ, KM, 'projects', 'Backend for club project', 10);
    completed(R, IG, 'ai-ml', 'Choosing an ML specialisation', 25, [4, 4, 4, 4, 'Useful perspective on research.']);

    // A session that already happened: mentor confirmed, junior must confirm (demo of credit award flow)
    const rid = request(
      R,
      A,
      'projects',
      'Guidance on my first ML project',
      'I want to build a beginner ML project for my resume. Which dataset and model should I pick?',
      'scheduled',
      4,
      ['machine learning', 'python'],
    );
    db.run(
      `INSERT INTO sessions (request_id, mentor_id, junior_id, starts_at, duration_min, mentor_confirmed) VALUES (?, ?, ?, ?, 60, 1)`,
      rid,
      ids[A],
      ids[R],
      iso(daysAgo(1, 13)),
    );

    // Pending requests for the demo senior (one anonymous), plus an old unanswered one for the admin monitor
    request(
      TM,
      A,
      'internships',
      'How to prepare for a data science internship?',
      'I know Python and SQL basics. What projects should I build before applying for data science internships this summer?',
      'pending',
      0,
      ['python', 'sql', 'machine learning'],
    );
    request(
      OJ,
      A,
      'hackathons',
      'Need help choosing a hackathon idea',
      'Our team of first years is joining a hackathon next month. How do we pick an idea that is doable in 24 hours?',
      'pending',
      0,
      [],
      true,
    );
    request(
      SK,
      'arjun.pawar@seniorbridge.demo',
      'projects',
      'Android project guidance',
      'I want to build my first Android app for the college library. Where do I start?',
      'pending',
      5,
      ['android'],
    );
    request(
      R,
      RD,
      'programming-dsa',
      'Starting DSA in second year',
      'Which language and resources should I use to start DSA in second year?',
      'accepted',
      1,
      ['dsa', 'c++'],
    );

    // Q&A
    const q = (asker: string, slug: string, title: string, body: string, anonymous: boolean, daysOld: number) =>
      db.run(
        'INSERT INTO questions (asker_id, category_id, title, body, is_anonymous, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        ids[asker],
        cat(slug),
        title,
        body,
        anonymous ? 1 : 0,
        iso(daysAgo(daysOld)),
      ).id;
    const ans = (qid: number, author: string, body: string) => {
      db.run('INSERT INTO answers (question_id, author_id, body) VALUES (?, ?, ?)', qid, ids[author], body);
      db.run(`UPDATE questions SET status = 'answered' WHERE id = ? AND asker_id <> ?`, qid, ids[author]);
    };
    const q1 = q(
      OJ,
      'academics',
      'Is it okay if I failed my first-year maths exam?',
      'I got a backlog in Engineering Mathematics. Will it affect placements? How do I clear it?',
      true,
      3,
    );
    ans(
      q1,
      RD,
      'Very common! Clear it in the next attempt; most companies only check for active backlogs at the time of placement. Practice previous year papers.',
    );
    const q2 = q(
      TM,
      'data-science',
      'Power BI or Tableau for internships?',
      'Which tool should I learn first for data analyst internships?',
      false,
      2,
    );
    ans(
      q2,
      PJ,
      'Power BI is more common in Indian service companies and has a free desktop version. Learn one well; concepts transfer.',
    );
    q(
      SK,
      'placements',
      'Can E&TC students sit for software company drives?',
      'Do IT companies allow E&TC students in campus placements? What should I prepare?',
      true,
      4,
    );
    const q4 = q(
      R,
      'hackathons',
      'How do I find teammates for a hackathon?',
      'None of my friends are into hackathons. How do I find a team?',
      true,
      1,
    );
    ans(
      q4,
      KM,
      'Check the Opportunities hub, seniors post team requirements there. Also join the coding club Discord.',
    );

    // Opportunities
    const today = campusDate();
    const opp = (
      owner: string,
      type: string,
      title: string,
      description: string,
      skills: string[],
      positions: number,
      deadlineIn: number,
      branch: string | null = null,
      minYear: number | null = null,
    ) =>
      db.run(
        `INSERT INTO opportunities (owner_id, type, title, description, skills, positions, branch_pref, min_year, deadline)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ids[owner],
        type,
        title,
        description,
        JSON.stringify(skills),
        positions,
        branch,
        minYear,
        addDays(today, deadlineIn),
      ).id;
    const o1 = opp(
      A,
      'hackathon-team',
      'Need 2 members for an AI hackathon team',
      'Building an AI study-planner for an upcoming inter-college hackathon. Looking for a Python/ML enthusiast and a frontend developer.',
      ['python', 'machine learning', 'react'],
      2,
      6,
    );
    opp(
      KM,
      'open-source',
      'Contribute to our open-source deployment CLI',
      'Beginner-friendly issues tagged good-first-issue. Learn Node.js, Docker and Git workflows.',
      ['node.js', 'git', 'docker'],
      4,
      20,
    );
    opp(
      SN,
      'learning-group',
      'Weekend React study group',
      'Six-week study group building a project together every weekend. Beginners welcome.',
      ['html', 'css', 'javascript', 'react'],
      10,
      9,
      null,
      1,
    );
    opp(
      RD,
      'internship-prep',
      'DSA interview prep circle (2nd/3rd year)',
      'Weekly timed DSA contests and mock interviews ahead of internship season.',
      ['dsa', 'c++', 'java'],
      8,
      2,
      null,
      2,
    );
    opp(
      IG,
      'research',
      'Research assistant: medical image classification',
      'Help with dataset preparation and baseline models for a student research paper.',
      ['python', 'deep learning', 'pytorch'],
      1,
      14,
      'AI&DS',
      3,
    );
    const o6 = opp(
      DEMO_ACCOUNTS.admin,
      'internship',
      'Summer internship: campus AI lab (faculty-approved)',
      'Eight-week unpaid research internship in the college AI lab. Work on data cleaning and baseline machine learning models with python and pandas.',
      ['python', 'pandas', 'machine learning', 'statistics'],
      3,
      12,
      null,
      2,
    );
    const o7 = opp(
      DEMO_ACCOUNTS.admin,
      'workshop',
      'SQL & Power BI hands-on workshop (T&P cell)',
      'Two-day workshop by the training and placement cell covering SQL joins, Excel and Power BI dashboards for analytics roles.',
      ['sql', 'excel', 'data visualization'],
      40,
      5,
    );
    opp(
      KM,
      'hackathon',
      'Inter-college 24h hackathon: team registrations',
      'Register as a team for the 24-hour hackathon. Web and app tracks. Mentors from SeniorBridge will help during the event.',
      ['git', 'javascript', 'react'],
      20,
      8,
    );
    for (const id of [o6, o7]) db.run('UPDATE opportunities SET verified = 1 WHERE id = ?', id);
    db.run(
      `INSERT INTO applications (opportunity_id, applicant_id, message) VALUES (?, ?, ?)`,
      o1,
      ids[TM],
      'I know Python and SQL and want to learn ML in a real project.',
    );

    // Campus Knowledge Memory (sample entries; "verified" ones were reviewed by the demo admin)
    const NK = 'neha.kapoor@seniorbridge.demo',
      AR = 'ananya.rao@seniorbridge.demo',
      VS = 'vikram.shinde@seniorbridge.demo';
    const know = (
      author: string,
      type: string,
      title: string,
      body: string,
      org: string,
      batch: number | null,
      slug: string | null,
      skills: string[],
      verified = false,
      helpfulBy: string[] = [],
    ) => {
      const id = db.run(
        `INSERT INTO knowledge_entries (author_id, type, title, body, organization, batch_year, category_id, verified)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ids[author],
        type,
        title,
        body,
        org,
        batch,
        slug ? cat(slug) : null,
        verified ? 1 : 0,
      ).id;
      tagEntitySkills(db, 'knowledge', id, skills, `${title} ${body}`);
      for (const h of helpfulBy) db.run('INSERT INTO knowledge_helpful (user_id, entry_id) VALUES (?, ?)', ids[h], id);
    };
    know(
      NK,
      'internship-experience',
      'How I got a data analyst internship at a fintech (batch 2025)',
      'Applied through LinkedIn referrals. Round 1 was an online SQL test (joins, GROUP BY, window functions). Round 2 was an Excel case study on transaction data. Round 3 asked me to explain a Power BI dashboard from my portfolio. My advice: build two dashboards on public datasets and practise explaining the business insight, not only the chart.',
      'Fintech company',
      2025,
      'data-science',
      ['sql', 'excel', 'data visualization', 'statistics'],
      true,
      [TM, R],
    );
    know(
      NK,
      'interview-tips',
      'Data analyst interviews: the SQL questions that keep coming up',
      'Second highest salary, running totals with window functions, customers with no orders (LEFT JOIN + IS NULL), month-over-month growth, de-duplicating rows, top N per group. Practise writing them by hand. Interviewers also ask basic statistics: mean vs median, outliers, and what a p-value means.',
      '',
      2025,
      'placements',
      ['sql', 'statistics'],
      true,
      [TM],
    );
    know(
      PJ,
      'resource',
      'Free resources to learn SQL, Excel and Power BI',
      'SQL: practise on free online SQL sandboxes and LeetCode database problems. Excel: pivot tables and XLOOKUP. Power BI: the official Microsoft Learn path is free. Do one end-to-end dashboard project per tool.',
      '',
      2027,
      'data-science',
      ['sql', 'excel', 'data visualization'],
      false,
      [TM],
    );
    know(
      A,
      'internship-experience',
      'Data science internship at a Pune analytics startup: what they asked',
      'Interview had a take-home churn prediction task in python with pandas and scikit-learn, then a discussion on feature engineering and evaluation metrics (precision vs recall). During the internship I used SQL daily. Learn pandas well before applying.',
      'Pune analytics startup',
      2026,
      'internships',
      ['python', 'pandas', 'machine learning', 'sql'],
      true,
      [R, SK],
    );
    know(
      A,
      'hackathon-learning',
      'SIH finalist: picking the problem statement and pitching',
      'Pick a problem where you can demo something working in 36 hours. Divide roles early: ML, backend, frontend, pitch. Judges loved a live demo plus one slide with impact numbers. Keep the ML model simple and explainable.',
      'Smart India Hackathon',
      2026,
      'hackathons',
      ['machine learning', 'python', 'git'],
      false,
      [OJ, R],
    );
    know(
      RD,
      'interview-tips',
      'Product-company SDE interviews: my 6-month DSA plan',
      'Months 1-2: arrays, strings, hashing, two pointers. Months 3-4: trees, graphs, DP patterns. Month 5: mock interviews with seniors. Month 6: revise and do company-tagged questions. Use C++ or Java consistently. Also revise DBMS, OS and computer networks basics.',
      'Product-based company',
      2026,
      'placements',
      ['dsa', 'c++', 'java', 'computer networks', 'system design'],
      true,
      [SK],
    );
    know(
      SN,
      'placement-experience',
      'Frontend internship interview: React rounds explained',
      'Round 1: JavaScript fundamentals (closures, promises, event loop). Round 2: build a small React component with state and API calls live. Round 3: discussion on my portfolio projects and TypeScript. Having a deployed portfolio helped a lot.',
      'SaaS product company',
      2026,
      'web-development',
      ['javascript', 'react', 'typescript', 'html', 'css'],
      false,
      [OJ],
    );
    know(
      KM,
      'hackathon-learning',
      'What we learned winning a Devfolio track prize',
      'Use a boring, reliable stack (Node.js + MongoDB) and spend saved time on the demo. Deploy early. Write a clear README. Git branches per feature avoided merge chaos at 3 AM.',
      'Devfolio hackathon',
      2027,
      'hackathons',
      ['node.js', 'mongodb', 'git', 'rest api'],
      false,
    );
    know(
      IG,
      'project-doc',
      'Medical X-ray classification: project write-up and dataset tips',
      'Used a public chest X-ray dataset, transfer learning with ResNet in PyTorch, and careful train/validation splits by patient to avoid leakage. Document your preprocessing and report per-class recall, not only accuracy.',
      'IIT summer programme',
      2026,
      'ai-ml',
      ['pytorch', 'deep learning', 'computer vision', 'python'],
      true,
    );
    know(
      AR,
      'resource',
      'GATE ECE preparation timeline that worked for me',
      'Start in third year with standard textbooks, previous year papers from month 4, and weekly full-length mocks in the last 3 months. Keep a formula notebook.',
      '',
      2026,
      'higher-studies',
      ['matlab'],
      false,
    );
    know(
      VS,
      'internship-experience',
      'Core mechanical internship: CAD round and what to carry',
      'The automotive supplier gave a 45-minute AutoCAD modelling test and asked about manufacturing processes. Carry printed drawings of your SAE BAJA work. Core companies value hands-on team projects.',
      'Automotive supplier',
      2026,
      'internships',
      ['autocad'],
      false,
    );

    // Knowledge-graph edges for every experience and opportunity
    for (const e of db.all('SELECT id, title, description FROM mentor_experiences'))
      tagEntitySkills(db, 'experience', e.id, [], `${e.title} ${e.description}`);
    for (const o of db.all('SELECT id, title, description, skills FROM opportunities'))
      tagEntitySkills(db, 'opportunity', o.id, JSON.parse(o.skills), `${o.title} ${o.description}`);

    // An open report for the admin moderation demo
    db.run(
      'INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?)',
      ids[TM],
      'question',
      q1,
      'Sample report: please check whether this belongs in academics.',
    );

    db.run(
      'INSERT INTO notifications (user_id, message, link) VALUES (?, ?, ?)',
      ids[R],
      'Welcome to SeniorBridge! Describe your goal on "Find Mentors" to get matched.',
      '/match',
    );
    db.run(
      'INSERT INTO notifications (user_id, message, link) VALUES (?, ?, ?)',
      ids[R],
      'Please confirm that "Guidance on my first ML project" took place',
      '/sessions',
    );
    db.run(
      'INSERT INTO notifications (user_id, message, link) VALUES (?, ?, ?)',
      ids[A],
      'You have 2 new mentorship requests',
      '/requests',
    );
  });
  console.info('Seeded demo data');
}

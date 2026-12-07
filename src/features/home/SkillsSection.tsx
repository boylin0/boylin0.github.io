import { Reveal } from '@/components/Reveal'
import { SectionTitle } from '@/components/SectionTitle'
import { SKILLS_ID } from '@/lib/sections'
import { GITHUB_PROFILE_URL, GITHUB_USER } from '@/lib/site'

const SKILLS = [
  { area: 'Web', items: ['React', 'Angular', 'Node.js', 'Express', 'Spring Boot'] },
  { area: 'Security', items: ['ZTNA', 'OWASP', 'Reverse engineering', 'Win32 internals'] },
  {
    area: 'DevSecOps',
    items: ['GitHub Actions', 'GitLab CI', 'Jenkins', 'Docker', 'SAST', 'DAST', 'SCA'],
  },
  {
    area: 'Infrastructure',
    items: [
      'Linux',
      'Proxmox VE',
      'VMware ESXi',
      'Cloudflare',
      'Terraform',
      'Ansible',
      'BIND9',
      'Postfix',
      'Dovecot',
    ],
  },
  { area: 'IoT', items: ['Raspberry Pi', 'ESP32', 'Arduino'] },
  {
    area: 'Languages',
    items: ['TypeScript', 'Java', 'Python', 'C', 'C++', 'C#', 'VB6', 'VB.NET', 'Dart', 'Flutter'],
  },
] as const

export function SkillsSection() {
  return (
    <section
      id={SKILLS_ID}
      aria-labelledby="skills-title"
      className="pr-(--gutter-right) pb-(--section-space) pl-(--gutter-left)"
    >
      <SectionTitle id="skills-title" title="What I work with" />
      <dl className="mt-12 grid gap-x-8 gap-y-10 min-[640px]:grid-cols-2 min-[1024px]:grid-cols-3">
        {SKILLS.map(({ area, items }, index) => (
          <div key={area}>
            <dt className="text-muted text-sm">
              <Reveal delay={index * 60}>{area}</Reveal>
            </dt>
            <dd className="mt-3">
              <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-lg">
                {items.map((item) => (
                  <li key={item}>
                    <Reveal delay={index * 60 + 80}>{item}</Reveal>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-10 text-lg">
        <a
          href={GITHUB_PROFILE_URL}
          target="_blank"
          rel="noopener"
          className="decoration-line hover:text-cobalt-soft hover:decoration-cobalt-soft rounded underline underline-offset-4 transition-colors"
        >
          <Reveal>More on github.com/{GITHUB_USER} ↗</Reveal>
        </a>
      </p>
    </section>
  )
}

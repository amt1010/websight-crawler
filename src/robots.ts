import robotsParser from 'robots-parser';

export interface RobotsChecker {
  isAllowed(url: string): boolean;
}

const USER_AGENT = 'WebSightCrawler';

export async function fetchRobots(rootUrl: string): Promise<RobotsChecker> {
  const robotsUrl = new URL('/robots.txt', rootUrl).toString();
  let body = '';
  try {
    const res = await fetch(robotsUrl);
    if (res.ok) {
      body = await res.text();
    }
  } catch {
    body = '';
  }
  const parser = robotsParser(robotsUrl, body);
  return {
    isAllowed(url: string): boolean {
      return parser.isAllowed(url, USER_AGENT) !== false;
    },
  };
}

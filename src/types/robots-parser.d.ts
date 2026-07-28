declare module 'robots-parser' {
  interface Robots {
    isAllowed(url: string, ua?: string): boolean | undefined;
  }
  function robotsParser(url: string, contents: string): Robots;
  export default robotsParser;
}

// @vitest-environment jsdom
import {afterEach,describe,expect,it,vi} from "vitest";
import {startPageDiagnostics,stopPageDiagnostics} from "./incident";
afterEach(()=>{stopPageDiagnostics();vi.restoreAllMocks();});
describe("page diagnostics lifecycle",()=>{
  it("preserves console behavior and restores it when recording stops",()=>{
    const original=vi.spyOn(console,"error").mockImplementation(()=>undefined),post=vi.spyOn(window,"postMessage").mockImplementation(()=>undefined);
    const value={private:"not serialized"};startPageDiagnostics("session");
    console.error("problem",value);
    expect(original).toHaveBeenCalledWith("problem",value);
    expect(post).toHaveBeenCalledWith(expect.objectContaining({type:"yunai:incident:diagnostic",sessionId:"session",text:"problem [对象，未采集]"}),location.origin);
    stopPageDiagnostics();expect(console.error).toBe(original);
    post.mockClear();console.error("after stop");expect(post).not.toHaveBeenCalled();
  });
  it("does not duplicate error listeners across navigation reinjection",()=>{
    const post=vi.spyOn(window,"postMessage").mockImplementation(()=>undefined);
    vi.spyOn(console,"error").mockImplementation(()=>undefined);
    startPageDiagnostics("old");startPageDiagnostics("new");
    window.dispatchEvent(new ErrorEvent("error",{message:"failure",filename:"https://oa.test/a.js",lineno:2}));
    expect(post).toHaveBeenCalledTimes(1);expect(post.mock.calls[0][0].sessionId).toBe("new");
    stopPageDiagnostics();post.mockClear();window.dispatchEvent(new ErrorEvent("error",{message:"late"}));expect(post).not.toHaveBeenCalled();
  });
  it("does not invoke arbitrary rejection objects while recording diagnostics",()=>{
    const post=vi.spyOn(window,"postMessage").mockImplementation(()=>undefined),convert=vi.fn(()=>"private object");
    vi.spyOn(console,"error").mockImplementation(()=>undefined);startPageDiagnostics("session");
    const event=new Event("unhandledrejection");Object.defineProperty(event,"reason",{value:{toString:convert}});window.dispatchEvent(event);
    expect(convert).not.toHaveBeenCalled();expect(post.mock.calls[0][0].text).toBe("Unhandled rejection: [对象，未采集]");
  });
});

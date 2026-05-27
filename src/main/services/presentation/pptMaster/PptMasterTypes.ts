export interface PptMasterCommandResult {
  exitCode: number;
  stderr: string;
  stdout: string;
}

export interface PptMasterPythonCommand {
  args: string[];
  command: string;
}

export interface PptMasterRuntime {
  finalizeSvgScriptPath: string;
  projectManagerScriptPath: string;
  pythonArgsPrefix: string[];
  pythonCommand: string;
  pythonVersion: string;
  requirementsPath: string;
  skillDir: string;
  sourcePdfToMdScriptPath: string;
  svgQualityCheckerScriptPath: string;
  svgToPptxScriptPath: string;
}

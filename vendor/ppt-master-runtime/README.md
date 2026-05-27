# PPTMaster Runtime Vendor Directory

This directory is copied into packaged builds as `resources/ppt-master-runtime`.

Before creating the Windows NSIS installer, run:

```powershell
pnpm prepare:pptmaster-runtime -- --python-embed-zip C:\path\to\python-3.12.x-embed-amd64.zip
```

The script creates `win32-x64\python.exe` and installs the Python packages
needed by PPTMaster into the embedded runtime. The generated runtime files are
ignored by Git because they are large binary build artifacts.

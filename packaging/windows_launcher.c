// Windows x64 console launcher for the isolated CPython distribution.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <wchar.h>

static int report_error(void) {
    fprintf(stderr, "Cannot load LunarMap static (Windows error %lu). Extract the complete ZIP first.\n",GetLastError());
    return 1;
}

int wmain(int argc, wchar_t **argv) {
    static wchar_t path[32768];
    DWORD n=GetModuleFileNameW(NULL,path,32768);
    if (!n || n>32720) return report_error();
    wchar_t *last=wcsrchr(path,L'\\');
    if (!last) return report_error();
    last[1]=0;
    if (!SetCurrentDirectoryW(path)) return report_error();
    wcscat(path,L"_internal");
    if (!SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_DEFAULT_DIRS) ||
        !AddDllDirectory(path)) return report_error();
    wcscat(path,L"\\python313.dll");
    HMODULE lib=LoadLibraryExW(path,NULL,LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR|LOAD_LIBRARY_SEARCH_DEFAULT_DIRS);
    if (!lib) return report_error();
    typedef int (*python_main)(int,wchar_t **);
    python_main main_fn=(python_main)GetProcAddress(lib,"Py_Main");
    if (!main_fn) return report_error();
    wchar_t **args=calloc((size_t)argc+4,sizeof(*args));
    if (!args) return 1;
    args[0]=argv[0]; args[1]=L"-B"; args[2]=L"-m"; args[3]=L"run";
    for (int i=1;i<argc;i++) args[i+3]=argv[i];
    int rc=main_fn(argc+3,args);
    free(args);
    return rc;
}

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <windows.h>
#include <bcrypt.h>
#include <shellapi.h>
#include <process.h>
#define closefd closesocket
#define strcasecmp _stricmp
#define strncasecmp _strnicmp
#define WORKER unsigned __stdcall
#else
#include <unistd.h>
#include <sys/stat.h>
#include <dirent.h>
#include <arpa/inet.h>
#include <pthread.h>
#include <signal.h>
#define closefd close
#define SOCKET int
#define INVALID_SOCKET (-1)
#define WORKER void*
#endif
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
typedef unsigned long long U64;
static SOCKET listener;
static char host[64],prefix[40],url[120],*page;
static int replace(const char *a,const char *b){
 char *at=strstr(page,a);
 if(!at||strstr(at+strlen(a),a))return 0;
 size_t n=at-page;
 char *buf=malloc(strlen(page)+strlen(b)+1);
 if(!buf)return 0;
 memcpy(buf,page,n);strcpy(buf+n,b);strcat(buf+n,at+strlen(a));
 free(page);page=buf;return 1;
}
static int prepare(void){
 FILE *f=fopen("LunarMapLite.html","rb");
 if(!f)return 0;
 fseek(f,0,SEEK_END);long n=ftell(f);rewind(f);
 if(n<1||n>32000000||!(page=malloc(n+1))||fread(page,1,n,f)!=(size_t)n){fclose(f);return 0;}
 fclose(f);page[n]=0;
 char *p=page,*d=p;
 while(*p){if(*p!='\r')*d++=*p;p++;}*d=0;
 #include "changes.h"
 return 1;
}
static int sendall(SOCKET s,const char *buf,int n){
 while(n>0){int k=send(s,buf,n,0);if(k<=0)return 0;buf+=k;n-=k;}return 1;
}
static void reply(SOCKET s,const char *type,const char *bytes,int n){
 char h[512];
 int k=snprintf(h,sizeof h,"HTTP/1.1 %s\r\nContent-Type: %s\r\nContent-Length: %d\r\nCache-Control: no-store\r\nConnection: close\r\nX-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nCross-Origin-Resource-Policy: same-origin\r\nReferrer-Policy: no-referrer\r\n\r\n",bytes?"200 OK":"404 Not Found",type,n);
 if(sendall(s,h,k)&&n)sendall(s,bytes,n);
}
static void fail(SOCKET s){reply(s,"text/plain",NULL,0);}
static const char hex[]="0123456789abcdef";
static void encode(char *out,const void *data,int n){
 const unsigned char *v=data;
 for(int i=0;i<n;i++){*out++=hex[v[i]>>4];*out++=hex[v[i]&15];}*out=0;
}
static int supported(char *name){
 char *ext=strrchr(name,'.');
 return name[0]!='.'&&ext&&(!strcasecmp(ext,".lmap")||!strcasecmp(ext,".atlas")||!strcasecmp(ext,".lroc")||!strcasecmp(ext,".zip")||!strcasecmp(ext,".tif")||!strcasecmp(ext,".tiff"));
}
// Requests carry numeric identifiers only. Enumerate regular files immediately
// under kernels and reject changed files instead of reusing stale offsets.
static void maps(SOCKET s,const char *request){
 U64 wanted=0,pos=0,len=0;
 char tail;
 if(request&&(sscanf(request,"%16llx/%16llu/%16llu%c",&wanted,&pos,&len,&tail)!=3||!len||len>16777216)){fail(s);return;}
 size_t used=0;
 char *list=request?NULL:malloc(1048576);
 if(!request&&!list){fail(s);return;}
 FILE *file=NULL;
#ifdef _WIN32
 DWORD attr=GetFileAttributesW(L"kernels");
 WIN32_FIND_DATAW info;
 HANDLE dir=(attr&FILE_ATTRIBUTE_REPARSE_POINT)?INVALID_HANDLE_VALUE:FindFirstFileW(L"kernels\\*",&info);
 if(dir!=INVALID_HANDLE_VALUE){do{
  if(info.dwFileAttributes&(FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT|FILE_ATTRIBUTE_HIDDEN))continue;
  char name[1100];
  if(!WideCharToMultiByte(CP_UTF8,WC_ERR_INVALID_CHARS,info.cFileName,-1,name,sizeof name,NULL,NULL))continue;
  U64 size=((U64)info.nFileSizeHigh<<32)|info.nFileSizeLow;
  U64 stamp=((U64)info.ftLastWriteTime.dwHighDateTime<<32)|info.ftLastWriteTime.dwLowDateTime;
#else
 struct stat st;
 DIR *dir=!lstat("kernels",&st)&&S_ISDIR(st.st_mode)?opendir("kernels"):NULL;
 if(dir){struct dirent *de;while((de=readdir(dir))){
  char *name=de->d_name,path[1200];snprintf(path,sizeof path,"kernels/%s",name);
  if(lstat(path,&st)||!S_ISREG(st.st_mode))continue;
  U64 size=st.st_size,stamp=st.st_mtime;
#endif
  if(!supported(name))continue;
  U64 id=14695981039346656037ULL;
  for(unsigned char *c=(unsigned char*)name;*c;c++)id=(id^*c)*1099511628211ULL;
  id=(id^size)*1099511628211ULL^stamp;
  if(!request){
   if(used+2*strlen(name)+64>1048576)break;
   used+=sprintf(list+used,"%016llx %llu ",id,size);
   encode(list+used,name,strlen(name));used+=2*strlen(name);list[used++]='\n';
  }else if(id==wanted&&pos<=size&&len<=size-pos){
#ifdef _WIN32
   wchar_t path[300]=L"kernels\\";wcscat(path,info.cFileName);file=_wfopen(path,L"rb");
#else
   file=fopen(path,"rb");
#endif
   break;
  }
#ifdef _WIN32
 }while(FindNextFileW(dir,&info));FindClose(dir);}
#else
 }closedir(dir);}
#endif
 if(!request){reply(s,"text/plain",list,(int)used);free(list);return;}
 if(!file){fail(s);return;}
 char *buf=malloc(len);
#ifdef _WIN32
 int ok=!_fseeki64(file,pos,SEEK_SET);
#else
 int ok=!fseeko(file,pos,SEEK_SET);
#endif
 if(buf&&ok&&fread(buf,1,len,file)==len)reply(s,"application/octet-stream",buf,(int)len);
 else fail(s);
 fclose(file);free(buf);
}
static void handle(SOCKET s){
#ifdef _WIN32
 DWORD timeout=3000;
#else
 struct timeval timeout={3,0};
#endif
 setsockopt(s,SOL_SOCKET,SO_RCVTIMEO,(const char*)&timeout,sizeof timeout);
 setsockopt(s,SOL_SOCKET,SO_SNDTIMEO,(const char*)&timeout,sizeof timeout);
 char buf[16384];int n=0;
 do{int k=recv(s,buf+n,sizeof(buf)-1-n,0);if(k<=0)return;n+=k;buf[n]=0;}while(!strstr(buf,"\r\n\r\n"));
 char *end=strstr(buf,"\r\n");*end=0;
 int matched=0;
 for(char *p=end+2;*p;p=end+2){
  end=strstr(p,"\r\n");if(!end||end==p)break;*end=0;
  if(!strncasecmp(p,"Host: ",6)){if(strcmp(p+6,host))return;matched++;}
 }
 char *version=strchr(buf+4,' ');
 if(matched!=1||strncmp(buf,"GET ",4)||!version||strncmp(buf+4,prefix,strlen(prefix))){fail(s);return;}
 *version=0;
 char *path=buf+4+strlen(prefix);
 if(!*path)reply(s,"text/html; charset=utf-8",page,(int)strlen(page));
 else if(!strcmp(path,"list"))maps(s,NULL);
 else if(!strncmp(path,"data/",5))maps(s,path+5);
 else fail(s);
}
static WORKER worker(void *arg){
 (void)arg;
 for(;;){SOCKET s=accept(listener,NULL,NULL);if(s==INVALID_SOCKET)break;handle(s);closefd(s);}
 return 0;
}
static int start(void){
 unsigned char random[16];
#ifdef _WIN32
 WSADATA ws;
 if(WSAStartup(MAKEWORD(2,2),&ws)||BCryptGenRandom(NULL,random,sizeof random,BCRYPT_USE_SYSTEM_PREFERRED_RNG))return 0;
#else
 signal(SIGPIPE,SIG_IGN);arc4random_buf(random,sizeof random);
#endif
 prefix[0]='/';encode(prefix+1,random,16);strcat(prefix,"/");
 listener=socket(AF_INET,SOCK_STREAM,0);
 struct sockaddr_in addr={0};addr.sin_family=AF_INET;addr.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
 addr.sin_port=htons(8799);
 if(bind(listener,(struct sockaddr*)&addr,sizeof addr)){
  addr.sin_port=0;if(bind(listener,(struct sockaddr*)&addr,sizeof addr))return 0;
 }
#ifdef _WIN32
 int size=sizeof addr;
#else
 socklen_t size=sizeof addr;
#endif
 if(getsockname(listener,(struct sockaddr*)&addr,&size)||listen(listener,64))return 0;
 snprintf(host,sizeof host,"127.0.0.1:%d",ntohs(addr.sin_port));
 snprintf(url,sizeof url,"http://%s%s",host,prefix);
 for(int i=0;i<10;i++){
#ifdef _WIN32
  uintptr_t h=_beginthreadex(NULL,0,worker,NULL,0,NULL);if(!h)return 0;CloseHandle((HANDLE)h);
#else
  pthread_t t;if(pthread_create(&t,NULL,worker,NULL))return 0;pthread_detach(t);
#endif
 }
 return 1;
}
#ifdef _WIN32
static wchar_t link[128];
static void launch(HWND w,const wchar_t *target){
 if((INT_PTR)ShellExecuteW(w,L"open",target,NULL,NULL,SW_SHOWNORMAL)<=32)
 MessageBoxW(w,L"无法自动打开，请复制窗口中的地址到浏览器。",L"LunarMap Lite",MB_ICONWARNING);
}
static INT_PTR CALLBACK dialog(HWND w,UINT m,WPARAM wp,LPARAM lp){
 (void)lp;
 if(m==WM_INITDIALOG){
  HICON ico=LoadIconW(GetModuleHandleW(NULL),MAKEINTRESOURCEW(1));
  SendMessageW(w,WM_SETICON,ICON_BIG,(LPARAM)ico);SendMessageW(w,WM_SETICON,ICON_SMALL,(LPARAM)ico);
  wchar_t msg[512];swprintf(msg,512,L"本地服务运行中，关闭此窗口将停止读取底图。\r\n%ls\r\n更换 kernels 中的底图后，刷新浏览器页面即可。",link);
  SetDlgItemTextW(w,112,msg);launch(w,link);return TRUE;
 }
 if(m==WM_CLOSE||(m==WM_COMMAND&&LOWORD(wp)==2)){EndDialog(w,0);return TRUE;}
 if(m==WM_COMMAND&&LOWORD(wp)==113){launch(w,link);return TRUE;}
 if(m==WM_COMMAND&&LOWORD(wp)==114){launch(w,L".\\kernels");return TRUE;}
 return FALSE;
}
int WINAPI wWinMain(HINSTANCE app,HINSTANCE prev,PWSTR cmd,int show){
 (void)prev;(void)cmd;(void)show;
 wchar_t path[32768];DWORD n=GetModuleFileNameW(NULL,path,32768);
 wchar_t *p=n&&n<32768?wcsrchr(path,L'\\'):NULL;
 if(p)*p=0;
 if(!p||!SetCurrentDirectoryW(path)||!prepare()){
  MessageBoxW(NULL,L"请将启动器与目录版 0.4.5 的 LunarMapLite.html 和 kernels 放在同一目录。",L"LunarMap Lite",MB_ICONERROR);return 1;
 }
 if(!start()){MessageBoxW(NULL,L"无法启动本地服务。",L"LunarMap Lite",MB_ICONERROR);return 2;}
 MultiByteToWideChar(CP_UTF8,0,url,-1,link,128);
 return DialogBoxParamW(app,MAKEINTRESOURCEW(101),NULL,dialog,0)==-1?3:0;
}
#else
int main(void){if(!prepare()||!start())return 1;puts(url);fflush(stdout);for(;;)pause();}
#endif

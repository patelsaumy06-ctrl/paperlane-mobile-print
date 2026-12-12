// SPDX-License-Identifier: GPL-2.0-only
// The adapter runs once per page in a fresh WebAssembly instance.
#include <gutenprint/gutenprint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
static int width, height, failed, length, capacity;
static unsigned char *rgba, *result;
static int cols(stp_image_t *i){return width;}
static int rows(stp_image_t *i){return height;}
static const char *app(stp_image_t *i){return "Paperlane";}
static stp_image_status_t read_row(stp_image_t *i,unsigned char *data,size_t limit,int y){
  if (failed || y<0 || y>=height || limit<width*3) return STP_IMAGE_STATUS_ABORT;
  unsigned char *p=rgba+y*width*4;
  for(int x=0;x<width;x++,p+=4){
    *data++=p[0]; *data++=p[1]; *data++=p[2];
  }
  return STP_IMAGE_STATUS_OK;
}
static void write_data(void *d,const char *bytes,size_t n){
  if(!n || failed)return;
  if(n>33554432-length){failed=1;return;}
  if(length+n>capacity){
    capacity=((length+n+1048575)/1048576)*1048576;
    unsigned char *p=realloc(result,capacity);
    if(!p){failed=1;return;}
    result=p;
  }
  memcpy(result+length,bytes,n);
  length+=n;
}
unsigned char *output(void){return result;}
int render(const char *name,unsigned char *pixels,int w,int h){
  if(w<=0||w>1240||h<=0||h>1754||stp_init())return -1;
  const stp_printer_t *printer=stp_get_printer_by_driver(name);
  if(!printer)return -2;
  width=w;height=h;rgba=pixels;
  stp_image_t image={.width=cols,.height=rows,.get_row=read_row,.get_appname=app};
  stp_vars_t *v=stp_vars_create();
  stp_set_printer_defaults(v,printer);
  stp_set_outfunc(v,write_data);
  stp_set_string_parameter(v,"PageSize","A4");
  stp_set_string_parameter(v,"MediaType","Plain");
  stp_set_string_parameter(v,"PrintingMode","Color");
  stp_set_string_parameter(v,"InputImageType","RGB");
  stp_set_string_parameter(v,"ChannelBitDepth","8");
  stp_set_string_parameter(v,"Quality","Standard");
  stp_set_string_parameter(v,"JobMode","Job");
  double l,r,b,t;
  stp_get_imageable_area(v,&l,&r,&b,&t);
  if(r-l<450||b-t<650)return -3;
  double scale=fmin((r-l-2)/w,(b-t-2)/h);
  stp_set_left(v,l+(r-l-w*scale)/2);
  stp_set_top(v,t+(b-t-h*scale)/2);
  stp_set_width(v,w*scale);
  stp_set_height(v,h*scale);
  if(!stp_verify(v))return -4;
  if(!stp_start_job(v,&image))return -7;
  int ok=stp_print(v,&image);
  if(!stp_end_job(v,&image))return -8;
  if(failed)return -5;
  return ok==1?length:-6;
}

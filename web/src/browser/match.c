// Exact nearest and second-nearest neighbors in two directions in one pass.
// No WebGPU or server required. Built for wasm32 with SIMD128.
#include <wasm_simd128.h>
#define LIMIT 2600
#define LANES 16
#define INF 0x7fffffff

static unsigned char bytes[2][LIMIT][128];
static v128_t expanded[2][LIMIT][LANES];
static int norm[2][LIMIT];
static int result[2 * LIMIT];
struct best {int i, first, second;};
static struct best left[LIMIT], right[LIMIT];

unsigned char *input(int side) {return &bytes[side][0][0];}
int *output(void) {return result;}

static inline int sum(v128_t v) {
    return wasm_i32x4_extract_lane(v,0) + wasm_i32x4_extract_lane(v,1)
         + wasm_i32x4_extract_lane(v,2) + wasm_i32x4_extract_lane(v,3);
}
static inline int dot(v128_t *a, v128_t *b) {
    v128_t x=wasm_i32x4_splat(0), y=wasm_i32x4_splat(0);
    #pragma clang loop unroll(full)
    for (int k=0;k<LANES;k+=2) {
        x=wasm_i32x4_add(x,wasm_i32x4_dot_i16x8(a[k],b[k]));
        y=wasm_i32x4_add(y,wasm_i32x4_dot_i16x8(a[k+1],b[k+1]));
    }
    return sum(wasm_i32x4_add(x,y));
}
static void prepare(int side,int count,struct best *dst) {
    for(int i=0;i<count;i++){
        dst[i]=(struct best){-1,INF,INF};
        v128_t *row=expanded[side][i];
        for(int k=0;k<LANES;k++)
            row[k]=wasm_u16x8_load8x8(&bytes[side][i][k*8]);
        norm[side][i]=dot(row,row);
    }
}
static inline void visit(struct best *b,int i,int d){
    if(d>=b->second)return;
    if(d<b->first){b->second=b->first;b->first=d;b->i=i;}
    else b->second=d;
}
int match(int n,int m){
    if(n<2||m<2||n>LIMIT||m>LIMIT)return 0;
    prepare(0,n,left);
    prepare(1,m,right);
    for(int j0=0;j0<m;j0+=64){
        int end=j0+64<m?j0+64:m;
        for(int i=0;i<n;i++){
            for(int j=j0;j<end;j++){
                int d=norm[0][i]+norm[1][j]-2*dot(expanded[0][i],expanded[1][j]);
                visit(left+i,j,d);
                visit(right+j,i,d);
            }
        }
    }
    int count=0;
    for(int i=0;i<n;i++){
        int j=left[i].i;
        if(j<0 || right[j].i!=i || left[i].first>155000)continue;
        int d=left[i].first;
        // Ratio test on squared distances, plus a reverse consistency check.
        if(d*100 >= left[i].second*69 || d*100 >= right[j].second*75)continue;
        result[2*count]=i;
        result[2*count+1]=j;
        count++;
    }
    return count;
}

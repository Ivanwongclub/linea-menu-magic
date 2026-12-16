// Label binary STL triangles connected by an exact shared vertex, without welding geometry.
// clang++ -std=c++17 -O3 -shared -fPIC shells.cpp -o shells.so
#include <cstdint>
#include <cstring>
#include <unordered_map>
#include <vector>
struct Point {
  float x,y,z;
  bool operator==(const Point& p) const {return x==p.x && y==p.y && z==p.z;}
};
struct Hash {
  size_t operator()(Point p) const {
    std::hash<float> h;
    return (h(p.x)*31+h(p.y))*31+h(p.z);
  }
};
extern "C" void shells(const char* data,int count,int* parent){
  std::unordered_map<Point,int,Hash> owners;
  owners.reserve(count/2);
  auto root=[&](int i){
    while(parent[i]!=i){parent[i]=parent[parent[i]];i=parent[i];}
    return i;
  };
  for(int i=0;i<count;i++){
    parent[i]=i;
    for(int j=0;j<3;j++){
      Point p;
      std::memcpy(&p,data+84+50LL*i+12*(j+1),12);
      auto entry=owners.emplace(p,i);
      if(!entry.second)parent[root(i)]=root(entry.first->second);
    }
  }
  for(int i=0;i<count;i++)parent[i]=root(i);
}

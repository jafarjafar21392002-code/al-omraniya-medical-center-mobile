import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
// The web app shares a few modules with mobile/src/lib. Give esbuild the
// compiler options directly so it never resolves mobile/tsconfig.json, which
// extends expo/tsconfig.base and needs mobile/node_modules to be installed.
export default defineConfig({
  plugins:[react()],
  esbuild:{tsconfigRaw:JSON.stringify({compilerOptions:{jsx:'react-jsx',target:'ES2022',useDefineForClassFields:true}})},
  server:{proxy:{'/api':{target:'http://127.0.0.1:4000',changeOrigin:true}}}
});

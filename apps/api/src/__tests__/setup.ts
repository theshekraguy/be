// Nest's DI reads constructor parameter types from decorator metadata at runtime.
// Without this polyfill loaded before any module, every provider resolves to
// undefined and the failure looks like a bug in the module graph.
import 'reflect-metadata';

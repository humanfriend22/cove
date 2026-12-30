import { mount } from 'svelte';
import { Router } from 'sv-router';
import { collectionHandlers } from './data/collections.ts';
import { connect } from './data/connection.svelte.ts';
import './router.ts';

connect(collectionHandlers);
mount(Router, { target: document.body });

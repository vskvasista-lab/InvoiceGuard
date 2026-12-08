if(location.pathname==='/') {
  await import('./supplied.js');
} else {
  document.body.replaceChildren(Object.assign(document.createElement('div'),{id:'root'}));
  document.body.removeAttribute('class');
  document.body.removeAttribute('id');
  await import('./main.jsx');
}
delete document.documentElement.dataset.loading;
